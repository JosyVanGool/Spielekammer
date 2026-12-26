import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Archive, Search, Plus, LogIn, LogOut, LibraryBig, Gamepad2, Tags, X, CheckCircle2, ImagePlus } from 'lucide-react';
import { supabase } from './supabase';

type Game = {
  id: string; title: string; min_players: number | null; max_players: number | null;
  min_playtime_minutes: number | null; max_playtime_minutes: number | null; cover_url?: string | null; categories: string[];
};
type CollectionRow = {
  id: string; game_id: string;
  games: Omit<Game, 'categories'> | Omit<Game, 'categories'>[] | null;
};

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [register, setRegister] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [minPlayers, setMinPlayers] = useState('2');
  const [maxPlayers, setMaxPlayers] = useState('4');
  const [minTime, setMinTime] = useState('30');
  const [maxTime, setMaxTime] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('gamechest-theme') || 'lime-cyan');
  const [categoryText, setCategoryText] = useState('');
  const [coverResults, setCoverResults] = useState<{id:string; name:string; year:string; image:string}[]>([]);
  const [coverUrl, setCoverUrl] = useState('');
  const [coverBusy, setCoverBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [message, setMessage] = useState('Melde dich an oder erstelle dein Konto, um deine Sammlung zu verwalten.');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('gamechest-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session?.user) void loadCollection(); else setGames([]); }, [session]);

  async function loadCollection() {
    if (!supabase || !session?.user) return;
    const { data, error } = await supabase.from('collection_entries')
      .select('id,game_id,games(id,title,min_players,max_players,min_playtime_minutes,max_playtime_minutes,cover_url)')
      .eq('user_id', session.user.id).order('created_at', { ascending: false });
    if (error) { setMessage('Deine Sammlung konnte nicht geladen werden: ' + error.message); return; }
    const rows = (data || []) as unknown as CollectionRow[];
    const entryIds = rows.map(row => row.id);
    let links: { collection_entry_id: string; categories: { name: string } | { name: string }[] | null }[] = [];
    if (entryIds.length) {
      const result = await supabase.from('collection_entry_categories')
        .select('collection_entry_id,categories(name)').in('collection_entry_id', entryIds);
      if (result.error) { setMessage('Kategorien konnten nicht geladen werden: ' + result.error.message); return; }
      links = (result.data || []) as unknown as typeof links;
    }
    setGames(rows.flatMap(row => {
      const game = Array.isArray(row.games) ? row.games[0] : row.games;
      if (!game) return [];
      const categories = links.filter(link => link.collection_entry_id === row.id).flatMap(link => {
        const category = Array.isArray(link.categories) ? link.categories[0] : link.categories;
        return category?.name ? [category.name] : [];
      });
      return [{ ...game, categories }];
    }));
    setMessage('Deine Sammlung ist aktuell.');
  }

  async function handleAuth(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    const result = register
      ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { nickname: nickname.trim() || undefined } } })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setMessage(result.error.message);
    else if (register && !result.data.session) setMessage('Fast geschafft! Bitte bestätige deine E-Mail-Adresse über den Link in deinem Postfach.');
    else setMessage(register ? 'Dein GAMECHEST-Konto ist angelegt.' : 'Du bist angemeldet. Willkommen zurück!');
  }

  async function searchCovers() {
    if (!title.trim()) { setMessage('Bitte gib zuerst einen Spieletitel ein.'); return; }
    setCoverBusy(true); setCoverResults([]); setMessage('Suche bei BoardGameGeek nach passenden Spielen …');
    try {
      const response = await fetch(`https://boardgamegeek.com/xmlapi2/search?type=boardgame&query=${encodeURIComponent(title.trim())}`);
      if (!response.ok) throw new Error(`Die Bildersuche antwortet gerade nicht (${response.status}).`);
      const xml = new DOMParser().parseFromString(await response.text(), 'text/xml');
      const items = Array.from(xml.querySelectorAll('item')).slice(0, 8);
      if (!items.length) { setMessage('Keine passenden Spiele gefunden. Du kannst später ein eigenes Cover auswählen.'); setCoverBusy(false); return; }
      const ids = items.map(item => item.getAttribute('id')).filter(Boolean) as string[];
      const detailResponse = await fetch(`https://boardgamegeek.com/xmlapi2/thing?id=${ids.join(',')}`);
      if (!detailResponse.ok) throw new Error('Die Cover konnten nicht geladen werden.');
      const detailXml = new DOMParser().parseFromString(await detailResponse.text(), 'text/xml');
      const results = Array.from(detailXml.querySelectorAll('item')).map(item => ({
        id: item.getAttribute('id') || '',
        name: item.querySelector('name[type="primary"]')?.getAttribute('value') || 'Unbekanntes Spiel',
        year: item.querySelector('yearpublished')?.getAttribute('value') || '',
        image: item.querySelector('image')?.textContent?.trim() || item.querySelector('thumbnail')?.textContent?.trim() || ''
      })).filter(item => item.image);
      setCoverResults(results);
      setMessage(results.length ? `${results.length} passende Cover gefunden. Wähle eines aus.` : 'Treffer gefunden, aber ohne verfügbares Cover.');
    } catch (error) {
      setMessage('Cover-Suche gerade nicht möglich: ' + (error instanceof Error ? error.message : 'Unbekannter Fehler') + ' Du kannst ein Bild auch über eine Bildadresse einfügen.');
    } finally { setCoverBusy(false); }
  }

  async function uploadCover(file?: File) {
    if (!file || !supabase || !session?.user) return;
    if (!file.type.startsWith('image/')) { setMessage('Bitte wähle eine Bilddatei aus.'); return; }
    if (file.size > 5 * 1024 * 1024) { setMessage('Das Bild darf höchstens 5 MB groß sein.'); return; }
    setCoverBusy(true);
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${session.user.id}/${crypto.randomUUID()}.${ext}`;
    const uploaded = await supabase.storage.from('game-covers').upload(path, file, { upsert: true });
    if (uploaded.error) { setMessage('Bild-Upload fehlgeschlagen: ' + uploaded.error.message + ' Bitte prüfe den Storage-Einrichtungsschritt.'); setCoverBusy(false); return; }
    const { data } = supabase.storage.from('game-covers').getPublicUrl(path);
    setCoverUrl(data.publicUrl); setCoverResults([]); setMessage('Eigenes Cover ausgewählt.'); setCoverBusy(false);
  }

  async function addGame(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !session?.user || !title.trim()) return;
    setBusy(true);
    const minP = minPlayers ? Number(minPlayers) : null;
    const maxP = maxPlayers ? Number(maxPlayers) : null;
    const minT = minTime ? Number(minTime) : null;
    const maxT = maxTime ? Number(maxTime) : null;
    if ((minP && maxP && maxP < minP) || (minT && maxT && maxT < minT)) {
      setBusy(false); setMessage('Bitte prüfe die Spieler- und Zeitangaben: Der Höchstwert darf nicht kleiner sein.'); return;
    }
    // Reuse an existing shared game record when its title matches; the collection entry stays personal.
    const existing = await supabase.from('games').select('id').ilike('title', title.trim()).limit(1).maybeSingle();
    let gameId = existing.data?.id;
    if (existing.error) { setBusy(false); setMessage('Spiel konnte nicht geprüft werden: ' + existing.error.message); return; }
    if (!gameId) {
      const created = await supabase.from('games').insert({ title: title.trim(), min_players: minP, max_players: maxP, min_playtime_minutes: minT, max_playtime_minutes: maxT, cover_url: coverUrl || null }).select('id').single();
      if (created.error) { setBusy(false); setMessage('Spiel konnte nicht angelegt werden: ' + created.error.message); return; }
      gameId = created.data.id;
    }
    const entry = await supabase.from('collection_entries').insert({ game_id: gameId, user_id: session.user.id }).select('id').single();
    if (entry.error) { setBusy(false); setMessage(entry.error.code === '23505' ? 'Dieses Spiel ist bereits in deiner Sammlung.' : 'Sammlungseintrag fehlgeschlagen: ' + entry.error.message); return; }
    const names = [...new Set(categoryText.split(',').map(value => value.trim()).filter(Boolean))];
    for (const name of names) {
      let category = await supabase.from('categories').select('id').eq('user_id', session.user.id).eq('name', name).maybeSingle();
      if (!category.data && !category.error) category = await supabase.from('categories').insert({ name, user_id: session.user.id }).select('id').single();
      if (category.error || !category.data) { setBusy(false); setMessage('Spiel gespeichert. Die Kategorie „' + name + '“ konnte aber nicht angelegt werden.'); await loadCollection(); return; }
      const linked = await supabase.from('collection_entry_categories').insert({ collection_entry_id: entry.data.id, category_id: category.data.id });
      if (linked.error) { setBusy(false); setMessage('Spiel gespeichert, aber eine Kategorie konnte nicht zugeordnet werden.'); await loadCollection(); return; }
    }
    setTitle(''); setCategoryText(''); setCoverUrl(''); setCoverResults([]); setShowAdd(false); setBusy(false);
    await loadCollection(); setMessage('Spiel wurde GAMECHEST hinzugefügt.');
  }

  const filtered = useMemo(() => games.filter(game => game.title.toLocaleLowerCase('de').includes(search.toLocaleLowerCase('de')) || game.categories.some(category => category.toLocaleLowerCase('de').includes(search.toLocaleLowerCase('de')))), [games, search]);

  const formatRange = (min: number | null, max: number | null, suffix: string) => {
    if (min == null && max == null) return '–';
    if (min == null) return `bis ${max} ${suffix}`;
    if (max == null || max === min) return `${min} ${suffix}`;
    return `${min}–${max} ${suffix}`;
  };

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top" aria-label="GAMECHEST Startseite"><span className="brand-mark"><Archive size={22}/></span><span>GAME<span className="lime">CHEST</span></span></a>
      <div className="top-actions">
        {session?.user && <label className="theme-picker" aria-label="Farbschema auswählen"><span>Design</span><select value={theme} onChange={event => setTheme(event.target.value)}><option value="lime-cyan">Lime &amp; Cyan</option><option value="ember-violet">Orange &amp; Violett</option><option value="coral-mint">Koralle &amp; Mint</option><option value="midnight-lavender">Blau &amp; Lavendel</option><option value="light">Helle Edition</option></select></label>}
        {session?.user ? <button className="quiet-button" onClick={() => supabase?.auth.signOut()}><LogOut size={16}/> Abmelden</button> : <span className="top-note">DEINE SPIELE. DEIN ÜBERBLICK.</span>}
      </div>
    </header>

    {!supabase ? <section className="panel"><h2>Verbindung noch nicht eingerichtet</h2><p>Bitte hinterlege die Supabase-Projektadresse und den öffentlichen Schlüssel in den Hosting-Einstellungen.</p></section> : !session ? <section className="auth-layout" id="top">
      <div className="welcome-copy"><div className="eyebrow">WILLKOMMEN IN DEINER SPIELWELT</div><h1>Deine Sammlung.<br/><span className="lime">Gut aufgehoben.</span></h1><p>Alle deine Brettspiele an einem Ort. Übersichtlich sortiert und jederzeit griffbereit.</p><div className="feature-line"><span><LibraryBig size={17}/> Deine Sammlung</span><span><Tags size={17}/> Deine Kategorien</span></div></div>
      <section className="panel auth-panel"><div className="panel-icon"><LogIn size={20}/></div><h2>{register ? 'Konto erstellen' : 'Schön, dass du da bist.'}</h2><p className="subtle">{register ? 'Erstelle deinen persönlichen GAMECHEST-Zugang.' : 'Melde dich an und öffne deine Spielesammlung.'}</p>
        <form onSubmit={handleAuth}>
          {register && <label>Dein Spitzname<input value={nickname} onChange={event => setNickname(event.target.value)} placeholder="Wie sollen dich Freunde sehen?" autoComplete="nickname"/></label>}
          <label>E-Mail-Adresse<input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="name@beispiel.de" autoComplete="email"/></label>
          <label>Passwort<input type="password" required minLength={6} value={password} onChange={event => setPassword(event.target.value)} placeholder="Mindestens 6 Zeichen" autoComplete={register ? 'new-password' : 'current-password'}/></label>
          <button className="primary-button" disabled={busy}>{busy ? 'Einen Moment …' : register ? 'Konto erstellen' : 'Anmelden'}</button>
          <button type="button" className="text-button" onClick={() => { setRegister(!register); setMessage(''); }}>{register ? 'Ich habe schon ein Konto' : 'Noch kein Konto? Jetzt registrieren'}</button>
        </form>
      </section>
    </section> : <>
      <section className="collection-heading"><div><div className="eyebrow">DEIN SPIELEREICH</div><h1>Meine <span className="lime">Sammlung</span></h1><p className="subtle">Schön, dass du wieder da bist, {session.user.user_metadata?.nickname || session.user.email?.split('@')[0] || 'Spieler'}.</p></div><div className="stat-card"><Gamepad2 size={22}/><strong>{games.length}</strong><span>Spiele</span></div></section>
      <section className="toolbar"><div className="search-box"><Search size={18}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Spiele oder Kategorien suchen …"/></div><button className="primary-button add-button" onClick={() => setShowAdd(!showAdd)}><Plus size={18}/> Neues Spiel</button></section>
      {showAdd && <section className="panel add-panel"><div className="panel-heading"><div><div className="eyebrow">DEINE SAMMLUNG ERWEITERN</div><h2>Neues Spiel hinzufügen</h2></div><button className="icon-button" onClick={() => setShowAdd(false)} aria-label="Schließen"><X size={19}/></button></div><form onSubmit={addGame}>
        <label>Spieltitel<input required value={title} onChange={event => setTitle(event.target.value)} placeholder="Zum Beispiel: Catan"/></label>
        <div className="cover-tools">
          <div className="cover-tools-row"><button type="button" className="secondary-button" onClick={searchCovers} disabled={coverBusy}><Search size={16}/>{coverBusy ? 'Suche läuft …' : 'Cover suchen'}</button><label className="upload-cover"> <ImagePlus size={16}/> Eigenes Bild hochladen<input type="file" accept="image/*" onChange={event => void uploadCover(event.target.files?.[0])}/></label></div>
          {coverUrl && <div className="selected-cover"><img src={coverUrl} alt="Ausgewähltes Spielecover"/><span>Cover ausgewählt</span><button type="button" className="text-button" onClick={() => setCoverUrl('')}>Entfernen</button></div>}
          {coverResults.length > 0 && <div className="cover-results">{coverResults.map(result => <button type="button" className={`cover-result ${coverUrl === result.image ? 'selected' : ''}`} key={result.id} onClick={() => {setCoverUrl(result.image);setCoverResults([]);setMessage('Cover ausgewählt.');}}><img src={result.image} alt={result.name}/><span>{result.name}{result.year ? ` (${result.year})` : ''}</span></button>)}</div>}
          <label className="cover-url-label">Oder Bildadresse einfügen (optional)<input type="url" value={coverUrl} onChange={event => setCoverUrl(event.target.value)} placeholder="https://…"/></label>
        </div>
        <div className="form-grid"><label>Spieler von<input type="number" min="1" value={minPlayers} onChange={event => setMinPlayers(event.target.value)}/></label><label>Spieler bis<input type="number" min="1" value={maxPlayers} onChange={event => setMaxPlayers(event.target.value)}/></label><label>Minuten von<input type="number" min="1" value={minTime} onChange={event => setMinTime(event.target.value)}/></label><label>Minuten bis <span className="subtle inline-hint">optional</span><input type="number" min="1" value={maxTime} onChange={event => setMaxTime(event.target.value)} placeholder="Kein Höchstwert"/></label></div>
        <label>Kategorien <span className="subtle inline-hint">Mehrere Kategorien mit Komma trennen</span><input value={categoryText} onChange={event => setCategoryText(event.target.value)} placeholder="Unterwasser, Abenteuer, Familie …"/></label>
        <button className="primary-button" disabled={busy}><Plus size={17}/>{busy ? 'Wird gespeichert …' : 'In meine Sammlung aufnehmen'}</button>
      </form></section>}
      <section className="games-section"><div className="section-heading"><h2>Deine Spiele</h2><span>{filtered.length} {filtered.length === 1 ? 'Spiel' : 'Spiele'}</span></div>
        {filtered.length ? <div className="game-grid">{filtered.map(game => <article className="game-card" key={game.id}><div className="game-cover">{game.cover_url ? <img src={game.cover_url} alt={`Cover von ${game.title}`} /> : <><span className="cover-die">✦</span><span className="cover-word">GAMECHEST</span></>}</div><div className="game-info"><h3>{game.title}</h3><p>{formatRange(game.min_players, game.max_players, 'Personen')} <span>·</span> {formatRange(game.min_playtime_minutes, game.max_playtime_minutes, 'Min.')}</p>{game.categories.length > 0 && <div className="chips">{game.categories.map(category => <span key={category}>{category}</span>)}</div>}</div></article>)}</div> : <div className="empty-state"><div className="empty-icon"><LibraryBig size={28}/></div><h3>{search ? 'Nichts gefunden' : 'Deine Truhe ist noch leer.'}</h3><p>{search ? 'Versuche einen anderen Suchbegriff.' : 'Füge dein erstes Spiel hinzu und baue deine Sammlung auf.'}</p>{!search && <button className="primary-button" onClick={() => setShowAdd(true)}><Plus size={17}/> Erstes Spiel hinzufügen</button>}</div>}
      </section>
    </>}
    <div className="status-message" role="status"><CheckCircle2 size={16}/>{message}</div>
    <footer><span>GAME<span className="lime">CHEST</span></span><span>DEINE SPIELE. GUT AUFGEHOBEN.</span></footer>
  </main>;
}
