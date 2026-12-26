import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Users, Trash2, Gamepad2, Heart, Star, X, Crown } from 'lucide-react';
import { supabase } from './supabase';

type Props = { user: any; onBack: () => void; onMessage: (value: string) => void };
type Friend = { friend_id: string; profiles: { nickname: string } | { nickname: string }[] | null };
type Group = { id: string; name: string; emoji: string; owner_id: string };
type Member = { user_id: string; role: string; profiles: { nickname: string } | { nickname: string }[] | null };
type GameInfo = { id: string; title: string; cover_url: string | null };
type SharedGame = { id: string; game_id: string; owner_user_id: string; games: GameInfo | GameInfo[] | null };
type CollectionGame = { id: string; title: string; cover_url: string | null };
type Preference = { game_id: string; preference: 'like' | 'want_to_play'; user_id: string };

export default function GroupsHub({ user, onBack, onMessage }: Props) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [collection, setCollection] = useState<CollectionGame[]>([]);
  const [selected, setSelected] = useState<Group | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [shared, setShared] = useState<SharedGame[]>([]);
  const [preferences, setPreferences] = useState<Preference[]>([]);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🎲');
  const [inviteFriend, setInviteFriend] = useState('');
  const [shareGame, setShareGame] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void load(); }, [user?.id]);
  useEffect(() => { if (selected) void loadGroup(selected); }, [selected?.id]);

  async function load() {
    if (!supabase || !user?.id) return;
    const [g, f, c] = await Promise.all([
      supabase.from('game_groups').select('id,name,emoji,owner_id').order('created_at', { ascending: false }),
      supabase.from('friend_connections').select('friend_id,profiles!friend_connections_friend_id_fkey(nickname)').eq('user_id', user.id),
      supabase.from('collection_entries').select('game_id,games(id,title,cover_url)').eq('user_id', user.id)
    ]);
    if (g.error) onMessage('Gruppen konnten nicht geladen werden: ' + g.error.message); else setGroups((g.data || []) as Group[]);
    if (f.error) onMessage('Freunde konnten nicht geladen werden: ' + f.error.message); else setFriends((f.data || []) as unknown as Friend[]);
    if (c.error) onMessage('Deine Spiele konnten nicht geladen werden: ' + c.error.message);
    else setCollection((c.data || []).flatMap((row: any) => { const game = Array.isArray(row.games) ? row.games[0] : row.games; return game ? [game] : []; }));
  }

  async function loadGroup(group: Group) {
    if (!supabase) return;
    const [m, s, p] = await Promise.all([
      supabase.from('group_members').select('user_id,role,profiles(nickname)').eq('group_id', group.id),
      supabase.from('group_games').select('id,game_id,owner_user_id,games(id,title,cover_url)').eq('group_id', group.id),
      supabase.from('group_game_preferences').select('game_id,preference,user_id').eq('group_id', group.id)
    ]);
    if (m.error) onMessage('Gruppenmitglieder konnten nicht geladen werden: ' + m.error.message); else setMembers((m.data || []) as unknown as Member[]);
    if (s.error) onMessage('Gemeinsame Spiele konnten nicht geladen werden: ' + s.error.message); else setShared((s.data || []) as unknown as SharedGame[]);
    if (p.error) onMessage('Spielmarkierungen konnten nicht geladen werden: ' + p.error.message); else setPreferences((p.data || []) as Preference[]);
  }

  async function createGroup() {
    if (!supabase || !name.trim()) return;
    setBusy(true);
    const created = await supabase.from('game_groups').insert({ owner_id: user.id, name: name.trim(), emoji }).select('id,name,emoji,owner_id').single();
    if (created.error) { onMessage('Gruppe konnte nicht erstellt werden: ' + created.error.message); setBusy(false); return; }
    const member = await supabase.from('group_members').insert({ group_id: created.data.id, user_id: user.id, role: 'owner' });
    setBusy(false);
    if (member.error) { onMessage('Gruppe wurde angelegt, aber die Mitgliedschaft konnte nicht gespeichert werden: ' + member.error.message); return; }
    setName(''); setEmoji('🎲'); await load(); setSelected(created.data as Group); onMessage('Deine Gruppe wurde erstellt.');
  }

  async function addFriend() {
    if (!supabase || !selected || !inviteFriend) return;
    setBusy(true);
    const result = await supabase.from('group_members').insert({ group_id: selected.id, user_id: inviteFriend, role: 'member' });
    setBusy(false);
    if (result.error) onMessage('Freund konnte nicht hinzugefügt werden: ' + result.error.message);
    else { setInviteFriend(''); await loadGroup(selected); onMessage('Freund wurde zur Gruppe hinzugefügt.'); }
  }

  async function addGame() {
    if (!supabase || !selected || !shareGame) return;
    setBusy(true);
    const result = await supabase.from('group_games').insert({ group_id: selected.id, game_id: shareGame, owner_user_id: user.id });
    setBusy(false);
    if (result.error) onMessage(result.error.code === '23505' ? 'Dieses Spiel hast du bereits zur Gruppe hinzugefügt.' : 'Spiel konnte nicht geteilt werden: ' + result.error.message);
    else { setShareGame(''); await loadGroup(selected); onMessage('Spiel wurde mit der Gruppe geteilt.'); }
  }

  async function setPreference(gameId: string, preference: 'like' | 'want_to_play') {
    if (!supabase || !selected) return;
    const existing = preferences.find(p => p.game_id === gameId && p.user_id === user.id);
    const next = existing?.preference === preference ? null : preference;
    const result = next
      ? await supabase.from('group_game_preferences').upsert({ group_id: selected.id, game_id: gameId, user_id: user.id, preference: next }, { onConflict: 'group_id,game_id,user_id' })
      : await supabase.from('group_game_preferences').delete().eq('group_id', selected.id).eq('game_id', gameId).eq('user_id', user.id);
    if (result.error) { onMessage('Markierung konnte nicht gespeichert werden: ' + result.error.message); return; }
    await loadGroup(selected);
  }

  async function removeGroup() {
    if (!supabase || !selected || selected.owner_id !== user.id) return;
    if (!window.confirm(`Möchtest du die Gruppe „${selected.name}“ wirklich löschen?`)) return;
    const result = await supabase.from('game_groups').delete().eq('id', selected.id);
    if (result.error) { onMessage('Gruppe konnte nicht gelöscht werden: ' + result.error.message); return; }
    setSelected(null); await load(); onMessage('Gruppe wurde gelöscht.');
  }

  async function removeMember(memberId: string) {
    if (!supabase || !selected) return;
    const result = await supabase.from('group_members').delete().eq('group_id', selected.id).eq('user_id', memberId);
    if (result.error) onMessage('Mitglied konnte nicht entfernt werden: ' + result.error.message);
    else await loadGroup(selected);
  }

  const uniqueGames = useMemo(() => {
    const map = new Map<string, { game: GameInfo; owners: string[] }>();
    shared.forEach(row => {
      const game = Array.isArray(row.games) ? row.games[0] : row.games;
      if (!game) return;
      const existing = map.get(row.game_id);
      const ownerName = members.find(m => m.user_id === row.owner_user_id);
      const profile = ownerName ? (Array.isArray(ownerName.profiles) ? ownerName.profiles[0] : ownerName.profiles) : null;
      const label = profile?.nickname || (row.owner_user_id === user.id ? 'Du' : 'Gruppenmitglied');
      if (existing) { if (!existing.owners.includes(label)) existing.owners.push(label); }
      else map.set(row.game_id, { game, owners: [label] });
    });
    return [...map.entries()].map(([id, value]) => ({ id, ...value })).sort((a,b) => a.game.title.localeCompare(b.game.title, 'de'));
  }, [shared, members, user.id]);

  return <section className="groups-hub">
    <div className="groups-heading"><button className="back-dashboard" onClick={selected ? () => setSelected(null) : onBack}><ArrowLeft size={16}/> {selected ? 'Alle Gruppen' : 'Zur Übersicht'}</button><div className="eyebrow">ZUSAMMEN SPIELEN</div><h1>{selected ? <>{selected.emoji} {selected.name}</> : <>Freunde <span className="lime">& Gruppen</span></>}</h1><p className="subtle">{selected ? 'Eure gemeinsame Spielesammlung und eure Favoriten.' : 'Erstellt Spielgruppen und entdeckt, welche Spiele ihr gemeinsam habt.'}</p></div>
    {!selected ? <>
      <section className="panel group-create"><div className="panel-heading"><div><div className="eyebrow">NEUE RUNDE</div><h2>Gruppe erstellen</h2></div><Users size={20}/></div><div className="group-create-row"><select aria-label="Gruppen-Emoji" value={emoji} onChange={e => setEmoji(e.target.value)}><option>🎲</option><option>🎯</option><option>🧙</option><option>🚀</option><option>🐉</option><option>🌊</option><option>🧩</option></select><input value={name} onChange={e => setName(e.target.value)} placeholder="Name deiner Gruppe" maxLength={50}/><button className="primary-button" onClick={() => void createGroup()} disabled={!name.trim() || busy}><Plus size={16}/> Erstellen</button></div></section>
      <div className="group-list">{groups.map(group => <button className="group-list-card" key={group.id} onClick={() => setSelected(group)}><span className="group-emoji">{group.emoji}</span><span><strong>{group.name}</strong><small>Gruppe öffnen</small></span><Users size={18}/></button>)}{!groups.length && <div className="empty-state"><div className="empty-icon"><Users size={26}/></div><h3>Noch keine Gruppen</h3><p>Erstelle deine erste Gruppe und lade deine Freunde ein.</p></div>}</div>
    </> : <>
      <div className="group-detail-actions">{selected.owner_id === user.id && <button className="delete-game-button" onClick={() => void removeGroup()}><Trash2 size={14}/> Gruppe löschen</button>}</div>
      <section className="panel group-members"><div className="panel-heading"><div><div className="eyebrow">EURE SPIELRUNDE</div><h2>Mitglieder ({members.length})</h2></div><Users size={20}/></div>
        <div className="group-member-list">{members.map(member => { const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles; return <div className="group-member-row" key={member.user_id}><span>{profile?.nickname || 'GAMECHEST-Mitglied'}</span>{member.role === 'owner' && <span className="owner-label"><Crown size={13}/> Leitung</span>}{selected.owner_id === user.id && member.user_id !== user.id && <button className="icon-button" aria-label="Mitglied entfernen" onClick={() => void removeMember(member.user_id)}><X size={15}/></button>}</div>; })}</div>
        {selected.owner_id === user.id && <div className="group-invite-row"><select value={inviteFriend} onChange={e => setInviteFriend(e.target.value)}><option value="">Freund auswählen …</option>{friends.filter(f => !members.some(m => m.user_id === f.friend_id)).map(f => { const p = Array.isArray(f.profiles) ? f.profiles[0] : f.profiles; return <option key={f.friend_id} value={f.friend_id}>{p?.nickname || 'GAMECHEST-Mitglied'}</option>; })}</select><button className="secondary-button" disabled={!inviteFriend || busy} onClick={() => void addFriend()}><Plus size={15}/> Hinzufügen</button></div>}
      </section>
      <section className="panel group-games"><div className="panel-heading"><div><div className="eyebrow">GEMEINSAMER SPIELVORRAT</div><h2>Unsere Spiele ({uniqueGames.length})</h2></div><Gamepad2 size={20}/></div>
        <p className="subtle">Teile Spiele aus deiner Sammlung mit der Gruppe. Doppelte Spiele werden zusammengefasst.</p>
        <div className="group-share-row"><select value={shareGame} onChange={e => setShareGame(e.target.value)}><option value="">Spiel aus meiner Sammlung …</option>{collection.filter(g => !shared.some(s => s.game_id === g.id && s.owner_user_id === user.id)).map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select><button className="secondary-button" disabled={!shareGame || busy} onClick={() => void addGame()}><Plus size={15}/> Teilen</button></div>
        <div className="shared-game-list">{uniqueGames.map(item => { const mine = preferences.find(p => p.game_id === item.id && p.user_id === user.id); return <article className="shared-game-row" key={item.id}><div className="shared-game-cover">{item.game.cover_url ? <img src={item.game.cover_url} alt=""/> : <Gamepad2 size={19}/>}</div><div className="shared-game-copy"><strong>{item.game.title}</strong><small>Wer hat's? {item.owners.join(', ')}</small></div><div className="preference-buttons"><button className={mine?.preference === 'like' ? 'active' : ''} title="Mag ich" aria-label="Mag ich" onClick={() => void setPreference(item.id, 'like')}><Heart size={16}/></button><button className={mine?.preference === 'want_to_play' ? 'active' : ''} title="Möchte ich spielen" aria-label="Möchte ich spielen" onClick={() => void setPreference(item.id, 'want_to_play')}><Star size={16}/></button></div></article>; })}{!uniqueGames.length && <p className="subtle">Noch keine Spiele geteilt. Wähle oben ein Spiel aus deiner Sammlung.</p>}</div>
        <div className="group-preference-legend"><span><Heart size={13}/> Mag ich</span><span><Star size={13}/> Möchte ich spielen</span></div>
      </section>
    </>}
  </section>;
}
