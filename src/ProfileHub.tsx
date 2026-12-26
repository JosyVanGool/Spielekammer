import { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import { UserRound, Users, Gift, QrCode, Camera, Plus, Trash2, Save, Copy, RefreshCw, ImagePlus } from 'lucide-react';
import { supabase } from './supabase';

type Props = { user: any; onMessage: (value: string) => void };
type Profile = { id: string; nickname: string; birthday: string | null; avatar_url: string | null; invite_token: string };
type WishList = { id: string; name: string; user_id: string };
type WishItem = { id: string; wishlist_id: string; title: string; note: string | null };
type Friend = { friend_id: string; profiles: { nickname: string; avatar_url: string | null } | { nickname: string; avatar_url: string | null }[] | null };

export default function ProfileHub({ user, onMessage }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [nickname, setNickname] = useState('');
  const [birthday, setBirthday] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [lists, setLists] = useState<WishList[]>([]);
  const [items, setItems] = useState<WishItem[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<{ id: string; nickname: string } | null>(null);
  const [friendLists, setFriendLists] = useState<WishList[]>([]);
  const [friendItems, setFriendItems] = useState<WishItem[]>([]);
  const [newList, setNewList] = useState('');
  const [activeList, setActiveList] = useState('');
  const [newWish, setNewWish] = useState('');
  const [wishNote, setWishNote] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void loadAll(); }, [user?.id]);
  useEffect(() => {
    if (!scanOpen) return;
    const scanner = new Html5Qrcode('gamechest-qr-reader');
    let stopped = false;
    scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, async (decoded) => {
      if (stopped) return;
      stopped = true;
      await scanner.stop().catch(() => undefined);
      setScanOpen(false);
      await connectFriend(decoded);
    }, () => undefined).catch((error) => { onMessage('Kamera konnte nicht gestartet werden. Bitte erlaube den Kamerazugriff oder nutze den Einladungscode.'); });
    return () => { stopped = true; if (scanner.isScanning) void scanner.stop().catch(() => undefined); };
  }, [scanOpen]);

  async function loadAll() {
    if (!supabase || !user?.id) return;
    const p = await supabase.from('profiles').select('id,nickname,birthday,avatar_url,invite_token').eq('id', user.id).maybeSingle();
    if (p.error) { onMessage('Profil konnte nicht geladen werden: ' + p.error.message); return; }
    if (p.data) { const row = p.data as Profile; setProfile(row); setNickname(row.nickname || ''); setBirthday(row.birthday || ''); setAvatarUrl(row.avatar_url || ''); }
    const l = await supabase.from('wishlists').select('id,name,user_id').eq('user_id', user.id).order('created_at');
    if (l.error) onMessage('Wunschlisten konnten nicht geladen werden: ' + l.error.message);
    else { setLists((l.data || []) as WishList[]); if (l.data?.length && !activeList) setActiveList(l.data[0].id); }
    const f = await supabase.from('friend_connections').select('friend_id,profiles!friend_connections_friend_id_fkey(nickname,avatar_url)').eq('user_id', user.id);
    if (!f.error) setFriends((f.data || []) as unknown as Friend[]);
    const li = await supabase.from('wishlist_items').select('id,wishlist_id,title,note').in('wishlist_id', (l.data || []).map((x: any) => x.id));
    if (!li.error) setItems((li.data || []) as WishItem[]);
  }

  async function saveProfile() {
    if (!supabase) return;
    if (!nickname.trim()) { onMessage('Bitte gib einen Benutzernamen ein.'); return; }
    setBusy(true);
    const result = await supabase.from('profiles').update({ nickname: nickname.trim(), birthday: birthday || null, avatar_url: avatarUrl.trim() || null }).eq('id', user.id);
    setBusy(false);
    if (result.error) { onMessage('Profil konnte nicht gespeichert werden: ' + result.error.message); return; }
    onMessage('Dein Profil wurde gespeichert.'); await loadAll();
  }

  async function uploadAvatar(file?: File) {
    if (!file || !supabase) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) { onMessage('Bitte wähle ein Bild bis maximal 5 MB aus.'); return; }
    setBusy(true);
    const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`;
    const uploaded = await supabase.storage.from('profile-photos').upload(path, file, { upsert: true });
    if (uploaded.error) { setBusy(false); onMessage('Profilbild-Upload fehlgeschlagen: ' + uploaded.error.message); return; }
    const url = supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl;
    setAvatarUrl(url); setBusy(false); onMessage('Profilbild ausgewählt. Bitte noch „Profil speichern“ tippen.');
  }

  async function openFriend(friendId: string, friendName: string) {
    if (!supabase) return;
    setSelectedFriend({ id: friendId, nickname: friendName });
    const result = await supabase.from('wishlists').select('id,name,user_id').eq('user_id', friendId).order('created_at');
    if (result.error) { onMessage('Wunschlisten konnten nicht geladen werden: ' + result.error.message); return; }
    const friendListRows = (result.data || []) as WishList[]; setFriendLists(friendListRows);
    const entries = friendListRows.length ? await supabase.from('wishlist_items').select('id,wishlist_id,title,note').in('wishlist_id', friendListRows.map(x => x.id)) : { data: [], error: null };
    if (entries.error) onMessage('Wunschlisteneinträge konnten nicht geladen werden: ' + entries.error.message);
    else setFriendItems((entries.data || []) as WishItem[]);
  }

  async function createList() {
    if (!supabase || !newList.trim()) return;
    const result = await supabase.from('wishlists').insert({ user_id: user.id, name: newList.trim() }).select('id,name,user_id').single();
    if (result.error) { onMessage('Wunschliste konnte nicht erstellt werden: ' + result.error.message); return; }
    setLists(current => [...current, result.data as WishList]); setActiveList(result.data.id); setNewList(''); onMessage('Wunschliste erstellt.');
  }

  async function addWish() {
    if (!supabase || !activeList || !newWish.trim()) return;
    const result = await supabase.from('wishlist_items').insert({ wishlist_id: activeList, title: newWish.trim(), note: wishNote.trim() || null }).select('id,wishlist_id,title,note').single();
    if (result.error) { onMessage('Spiel konnte nicht auf die Wunschliste gesetzt werden: ' + result.error.message); return; }
    setItems(current => [...current, result.data as WishItem]); setNewWish(''); setWishNote(''); onMessage('Spiel zur Wunschliste hinzugefügt.');
  }

  async function deleteWish(item: WishItem) {
    if (!supabase || !window.confirm(`„${item.title}“ von der Wunschliste entfernen?`)) return;
    const result = await supabase.from('wishlist_items').delete().eq('id', item.id);
    if (result.error) { onMessage('Eintrag konnte nicht entfernt werden: ' + result.error.message); return; }
    setItems(current => current.filter(x => x.id !== item.id));
  }

  async function connectFriend(tokenValue: string) {
    if (!supabase || !tokenValue.trim()) return;
    setBusy(true);
    const result = await supabase.rpc('connect_friend_by_token', { p_token: tokenValue.trim() });
    setBusy(false);
    if (result.error) { onMessage('Verbindung konnte nicht hergestellt werden: ' + result.error.message); return; }
    onMessage(result.data === 'already_connected' ? 'Ihr seid bereits miteinander verbunden.' : 'Freund erfolgreich hinzugefügt!');
    setManualToken(''); await loadAll();
  }

  async function renewToken() {
    if (!supabase || !window.confirm('Möchtest du deinen QR-Code wirklich erneuern? Der bisherige Code wird danach ungültig.')) return;
    const token = crypto.randomUUID();
    const result = await supabase.from('profiles').update({ invite_token: token }).eq('id', user.id);
    if (result.error) { onMessage('QR-Code konnte nicht erneuert werden: ' + result.error.message); return; }
    await loadAll(); onMessage('Dein QR-Code wurde erneuert.');
  }

  const activeItems = useMemo(() => items.filter(item => item.wishlist_id === activeList), [items, activeList]);
  const inviteUrl = profile?.invite_token ? `GAMECHEST:${profile.invite_token}` : '';

  return <section className="profile-hub">
    <div className="profile-hub-heading"><div><div className="eyebrow">DEIN PERSÖNLICHER BEREICH</div><h1>Profil &amp; <span className="lime">Freunde</span></h1><p className="subtle">Dein Profil, deine Wünsche und deine Spielrunde.</p></div></div>
    <div className="profile-layout">
      <section className="panel profile-card">
        <div className="panel-heading"><div><div className="eyebrow">DEIN PROFIL</div><h2>Persönliche Angaben</h2></div><UserRound size={20}/></div>
        <div className="profile-avatar-row"><div className="profile-avatar">{avatarUrl ? <img src={avatarUrl} alt="Profilbild"/> : <UserRound size={34}/>}</div><label className="upload-cover"><ImagePlus size={16}/> Profilbild wählen<input type="file" accept="image/*" onChange={event => void uploadAvatar(event.target.files?.[0])}/></label></div>
        <label>Benutzername<input required value={nickname} onChange={event => setNickname(event.target.value)} placeholder="Dein Anzeigename"/></label>
        <label>Geburtstag <span className="subtle inline-hint">optional · für Freunde sichtbar</span><input type="date" value={birthday} onChange={event => setBirthday(event.target.value)}/></label>
        <label>E-Mail-Adresse <input value={user.email || ''} disabled/></label>
        <button className="primary-button" onClick={() => void saveProfile()} disabled={busy}><Save size={16}/> Profil speichern</button>
      </section>

      <section className="panel qr-card">
        <div className="panel-heading"><div><div className="eyebrow">VOR ORT VERNETZEN</div><h2>Dein GAMECHEST-Code</h2></div><QrCode size={21}/></div>
        <p className="subtle">Zeige diesen Code Freunden beim Spieleabend. Nach dem Scannen seid ihr direkt miteinander verbunden.</p>
        {inviteUrl && <div className="qr-frame"><QRCodeSVG value={inviteUrl} size={210} level="H" includeMargin/></div>}
        <div className="qr-actions"><button className="secondary-button" onClick={() => { void navigator.clipboard.writeText(inviteUrl); onMessage('Einladungscode kopiert.'); }}><Copy size={15}/> Code kopieren</button><button className="secondary-button" onClick={() => void renewToken()}><RefreshCw size={15}/> Code erneuern</button></div>
        <div className="subtle small-note">Der Code bleibt dauerhaft gleich, bis du ihn selbst erneuerst.</div>
      </section>

      <section className="panel friends-card">
        <div className="panel-heading"><div><div className="eyebrow">DEINE SPIELRUNDE</div><h2>Freunde</h2></div><Users size={20}/></div>
        <button className="primary-button" onClick={() => setScanOpen(value => !value)}><Camera size={16}/>{scanOpen ? 'Scanner schließen' : 'QR-Code scannen'}</button>
        {scanOpen && <div className="scanner-wrap"><div id="gamechest-qr-reader"/><p className="subtle">Halte den QR-Code des anderen Mitglieds in die Kamera.</p></div>}
        <div className="manual-add"><label>Alternativ Einladungscode eingeben<input value={manualToken} onChange={event => setManualToken(event.target.value.replace(/^GAMECHEST:/, ''))} placeholder="Einladungscode"/></label><button className="secondary-button" disabled={!manualToken.trim() || busy} onClick={() => void connectFriend(manualToken)}><Plus size={15}/> Hinzufügen</button></div>
        <div className="friend-list"><h3>Verbunden ({friends.length})</h3>{friends.length ? friends.map(friend => { const p = Array.isArray(friend.profiles) ? friend.profiles[0] : friend.profiles; return <div className="friend-row" key={friend.friend_id}><div className="friend-avatar">{p?.avatar_url ? <img src={p.avatar_url} alt=""/> : <UserRound size={18}/>}</div><button type="button" className="friend-open" onClick={() => void openFriend(friend.friend_id, p?.nickname || 'GAMECHEST-Mitglied')}><strong>{p?.nickname || 'GAMECHEST-Mitglied'}</strong><span>Wunschlisten ansehen</span></button></div>; }) : <p className="subtle">Noch keine Freunde verbunden. Scanne den Code eines Mitspielers.</p>}</div>
      </section>

      {selectedFriend && <section className="panel friend-wishlist-card">
        <div className="panel-heading"><div><div className="eyebrow">FREUNDESPROFIL</div><h2>Wunschlisten von {selectedFriend.nickname}</h2></div><button className="text-button" onClick={() => setSelectedFriend(null)}>Schließen</button></div>
        {friendLists.length ? friendLists.map(list => <div className="friend-wishlist-list" key={list.id}><h3>{list.name}</h3>{friendItems.filter(item => item.wishlist_id === list.id).map(item => <div className="wish-row" key={item.id}><div><strong>{item.title}</strong>{item.note && <p className="subtle">{item.note}</p>}</div></div>)}{!friendItems.some(item => item.wishlist_id === list.id) && <p className="subtle">Diese Liste ist noch leer.</p>}</div>) : <p className="subtle">Noch keine Wunschlisten vorhanden.</p>}
      </section>}

      <section className="panel wishlist-card">
        <div className="panel-heading"><div><div className="eyebrow">IDEEN FÜR DEINEN SPIELETISCH</div><h2>Meine Wunschlisten</h2></div><Gift size={20}/></div>
        <p className="subtle">Deine Freunde können deine Wunschlisten einsehen – so finden sie leichter ein Spiel, das du noch nicht besitzt.</p>
        <div className="create-list-row"><input value={newList} onChange={event => setNewList(event.target.value)} placeholder="Name der neuen Wunschliste"/><button className="secondary-button" onClick={() => void createList()} disabled={!newList.trim()}><Plus size={15}/> Liste</button></div>
        {lists.length > 0 ? <><label>Wunschliste auswählen<select value={activeList} onChange={event => setActiveList(event.target.value)}>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}</select></label><div className="wish-add"><input value={newWish} onChange={event => setNewWish(event.target.value)} placeholder="Welches Spiel wünschst du dir?"/><input value={wishNote} onChange={event => setWishNote(event.target.value)} placeholder="Notiz (optional)"/><button className="primary-button" onClick={() => void addWish()} disabled={!newWish.trim()}><Plus size={15}/> Hinzufügen</button></div><div className="wish-list">{activeItems.map(item => <div className="wish-row" key={item.id}><div><strong>{item.title}</strong>{item.note && <p className="subtle">{item.note}</p>}</div><button className="icon-button" onClick={() => void deleteWish(item)} aria-label="Wunsch entfernen"><Trash2 size={16}/></button></div>)}{!activeItems.length && <p className="subtle">Diese Wunschliste ist noch leer.</p>}</div></> : <p className="subtle">Erstelle deine erste Wunschliste.</p>}
      </section>
    </div>
  </section>;
}
