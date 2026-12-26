import { FormEvent, useEffect, useMemo, useState } from 'react';
import ProfileHub from './ProfileHub';
import GroupsHub from './GroupsHub';
import { Archive, Search, Plus, LogIn, LogOut, LibraryBig, Gamepad2, Tags, X, CheckCircle2, ImagePlus, Pencil, Trash2, LayoutGrid, List, ArrowUpDown, UserRound, Users, Heart, Sparkles, Settings, ChevronRight, House } from 'lucide-react';
import { supabase } from './supabase';

type GameType = 'base' | 'expansion' | 'series';
type Game = {
  id: string; collection_entry_id: string; title: string; min_players: number | null; max_players: number | null;
  min_playtime_minutes: number | null; max_playtime_minutes: number | null; cover_url?: string | null;
  game_type: GameType; base_game_id: string | null; categories: string[];
};
type GameRecord = Omit<Game, 'collection_entry_id' | 'categories'>;
type CollectionRow = { id: string; game_id: string; games: GameRecord | GameRecord[] | null };

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [register, setRegister] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState('title-asc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [title, setTitle] = useState('');
  const [minPlayers, setMinPlayers] = useState('2');
  const [maxPlayers, setMaxPlayers] = useState('4');
  const [minTime, setMinTime] = useState('30');
  const [maxTime, setMaxTime] = useState('');
  const [theme, setTheme] = useState(() => localStorage.getItem('gamechest-theme') || 'lime-cyan');
  const [categoryText, setCategoryText] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [gameType, setGameType] = useState<GameType>('base');
  const [baseGameId, setBaseGameId] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [message, setMessage] = useState('Melde dich an oder erstelle dein Konto, um deine Sammlung zu verwalten.');
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'collection' | 'profile' | 'groups'>('dashboard');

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
      .select('id,game_id,games(id,title,min_players,max_players,min_playtime_minutes,max_playtime_minutes,cover_url,game_type,base_game_id)')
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
      return [{ ...game, collection_entry_id: row.id, game_type: game.game_type || 'base', base_game_id: game.base_game_id || null, categories }];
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
    setCoverUrl(data.publicUrl); setMessage('Eigenes Cover ausgewählt.'); setCoverBusy(false);
  }

  function resetForm() {
    setTitle(''); setMinPlayers('2'); setMaxPlayers('4'); setMinTime('30'); setMaxTime('');
    setCategoryText(''); setCoverUrl(''); setGameType('base'); setBaseGameId(''); setEditingId(null);
  }

  function startEdit(game: Game) {
    setEditingId(game.id); setTitle(game.title);
    setMinPlayers(game.min_players?.toString() || ''); setMaxPlayers(game.max_players?.toString() || '');
    setMinTime(game.min_playtime_minutes?.toString() || ''); setMaxTime(game.max_playtime_minutes?.toString() || '');
    setCategoryText(game.categories.join(', ')); setCoverUrl(game.cover_url || '');
    setGameType(game.game_type || 'base'); setBaseGameId(game.base_game_id || '');
    setShowAdd(true); window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveGame(event: FormEvent) {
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
    if (gameType === 'expansion' && !baseGameId) {
      setBusy(false); setMessage('Bitte wähle das Grundspiel aus, zu dem diese Erweiterung gehört.'); return;
    }
    const gameData = {
      title: title.trim(), min_players: minP, max_players: maxP,
      min_playtime_minutes: minT, max_playtime_minutes: maxT,
      cover_url: coverUrl || null, game_type: gameType,
      base_game_id: gameType === 'expansion' ? baseGameId : null
    };

    if (editingId) {
      const updated = await supabase.from('games').update(gameData).eq('id', editingId);
      if (updated.error) { setBusy(false); setMessage('Änderung konnte nicht gespeichert werden: ' + updated.error.message); return; }
      const entryId = games.find(game => game.id === editingId)?.collection_entry_id;
      if (entryId) {
        const removed = await supabase.from('collection_entry_categories').delete().eq('collection_entry_id', entryId);
        if (removed.error) { setBusy(false); setMessage('Spieldaten gespeichert, Kategorien konnten aber nicht aktualisiert werden: ' + removed.error.message); await loadCollection(); return; }
        const names = [...new Set(categoryText.split(',').map(value => value.trim()).filter(Boolean))];
        for (const name of names) {
          let category = await supabase.from('categories').select('id').eq('user_id', session.user.id).eq('name', name).maybeSingle();
          if (!category.data && !category.error) category = await supabase.from('categories').insert({ name, user_id: session.user.id }).select('id').single();
          if (category.error || !category.data) { setBusy(false); setMessage('Spieldaten gespeichert, eine Kategorie konnte aber nicht angelegt werden.'); await loadCollection(); return; }
          const linked = await supabase.from('collection_entry_categories').insert({ collection_entry_id: entryId, category_id: category.data.id });
          if (linked.error) { setBusy(false); setMessage('Spieldaten gespeichert, eine Kategorie konnte nicht zugeordnet werden.'); await loadCollection(); return; }
        }
      }
      setBusy(false); setShowAdd(false); resetForm(); await loadCollection(); setMessage('Änderungen wurden gespeichert.'); return;
    }

    const existing = await supabase.from('games').select('id').ilike('title', title.trim()).limit(1).maybeSingle();
    let gameId = existing.data?.id;
    if (existing.error) { setBusy(false); setMessage('Spiel konnte nicht geprüft werden: ' + existing.error.message); return; }
    if (!gameId) {
      const created = await supabase.from('games').insert(gameData).select('id').single();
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
    setBusy(false); setShowAdd(false); resetForm(); await loadCollection(); setMessage('Spiel wurde GAMECHEST hinzugefügt.');
  }

  const allCategories = useMemo(() => [...new Set(games.flatMap(game => game.categories))].sort((a, b) => a.localeCompare(b, 'de')), [games]);

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('de');
    const result = games.filter(game => {
      const matchesSearch = !term || game.title.toLocaleLowerCase('de').includes(term) || game.categories.some(category => category.toLocaleLowerCase('de').includes(term));
      const matchesCategories = selectedCategories.length === 0 || selectedCategories.some(category => game.categories.includes(category));
      return matchesSearch && matchesCategories;
    });
    const numberOrInfinity = (value: number | null) => value == null ? Number.POSITIVE_INFINITY : value;
    return result.sort((a, b) => {
      if (sortBy === 'title-desc') return b.title.localeCompare(a.title, 'de');
      if (sortBy === 'players-asc') return numberOrInfinity(a.min_players) - numberOrInfinity(b.min_players) || a.title.localeCompare(b.title, 'de');
      if (sortBy === 'time-asc') return numberOrInfinity(a.min_playtime_minutes) - numberOrInfinity(b.min_playtime_minutes) || a.title.localeCompare(b.title, 'de');
      return a.title.localeCompare(b.title, 'de');
    });
  }, [games, search, selectedCategories, sortBy]);

  function toggleCategory(category: string) {
    setSelectedCategories(current => current.includes(category) ? current.filter(item => item !== category) : [...current, category]);
  }

  async function deleteGame(game: Game) {
    if (!supabase || !session?.user) return;
    const confirmed = window.confirm(`„${game.title}“ wirklich aus deiner Sammlung entfernen? Das Spiel selbst bleibt in GAMECHEST erhalten.`);
    if (!confirmed) return;
    setBusy(true);
    const links = await supabase.from('collection_entry_categories').delete().eq('collection_entry_id', game.collection_entry_id).select('collection_entry_id');
    if (links.error) { setBusy(false); setMessage('Das Spiel konnte nicht entfernt werden: ' + links.error.message); return; }
    const removed = await supabase.from('collection_entries').delete().eq('id', game.collection_entry_id).eq('user_id', session.user.id).select('id');
    if (removed.error) { setBusy(false); setMessage('Das Spiel konnte nicht aus deiner Sammlung entfernt werden: ' + removed.error.message); return; }
    if (!removed.data?.length) { setBusy(false); setMessage('Der Eintrag wurde nicht gelöscht. Bitte prüfe die Supabase-Berechtigungen für collection_entries.'); return; }
    setGames(current => current.filter(item => item.collection_entry_id !== game.collection_entry_id));
    setBusy(false);
    setMessage(`„${game.title}“ wurde aus deiner Sammlung entfernt. Der Spieldatensatz bleibt erhalten.`);
  }

  const formatRange = (min: number | null, max: number | null, suffix: string) => {
    if (min == null && max == null) return '–';
    if (min == null) return `bis ${max} ${suffix}`;
    if (max == null || max === min) return `${min} ${suffix}`;
    return `${min}–${max} ${suffix}`;
  };

  return <main className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top" onClick={event => { if (session?.user) { event.preventDefault(); setActiveTab('dashboard'); } }} aria-label="GAMECHEST Startseite"><span className="brand-mark"><Archive size={22}/></span><span>GAME<span className="lime">CHEST</span></span></a>
      <div className="top-actions">
        {session?.user && <label className="theme-picker" aria-label="Farbschema auswählen"><span>Design</span><select value={theme} onChange={event => setTheme(event.target.value)}><option value="lime-cyan">Lime &amp; Cyan</option><option value="ember-violet">Orange &amp; Violett</option><option value="coral-mint">Koralle &amp; Mint</option><option value="midnight-lavender">Blau &amp; Lavendel</option><option value="light">Helle Edition</option></select></label>}
        {session?.user && <button type="button" className="header-profile-button" onClick={() => setActiveTab('profile')} aria-label="Profil und Freunde öffnen" title="Profil & Freunde"><UserRound size={19}/></button>}
        {session?.user ? <button className="quiet-button signout-button" onClick={() => supabase?.auth.signOut()} aria-label="Abmelden"><LogOut size={16}/><span>Abmelden</span></button> : <span className="top-note">DEINE SPIELE. DEIN ÜBERBLICK.</span>}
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
    </section> : activeTab === 'profile' ? <ProfileHub user={session.user} onMessage={setMessage}/> : activeTab === 'groups' ? <GroupsHub user={session.user} onBack={() => setActiveTab('dashboard')} onMessage={setMessage}/> : activeTab === 'dashboard' ? <section className="dashboard">
      <div className="dashboard-heading"><div className="eyebrow">DEIN SPIELEREICH</div><h1>Willkommen zurück, <span className="lime">{session.user.user_metadata?.nickname || session.user.email?.split('@')[0] || 'Spieler'}</span>!</h1><p className="subtle">Was möchtest du heute machen?</p></div>
      <button type="button" className="dashboard-main-tile" onClick={() => setActiveTab('collection')}><span className="dashboard-main-icon"><LibraryBig size={30}/></span><span className="dashboard-main-copy"><span className="eyebrow">DEIN SPIELEREICH</span><strong>Meine Sammlung</strong><span>Alle deine Spiele an einem Ort – übersichtlich und griffbereit.</span><em>Sammlung öffnen <ChevronRight size={17}/></em></span><span className="dashboard-count"><strong>{games.length}</strong><span>{games.length === 1 ? 'Spiel' : 'Spiele'}</span></span></button>
      <div className="dashboard-grid">
        <button type="button" className="dashboard-tile" onClick={() => setActiveTab('groups')}><span className="dashboard-tile-icon"><Users size={21}/></span><strong>Freunde &amp; Gruppen</strong><span>Deine Kontakte und gemeinsame Spielwelten.</span><ChevronRight size={16} className="tile-arrow"/></button>
        <button type="button" className="dashboard-tile" onClick={() => setActiveTab('profile')}><span className="dashboard-tile-icon"><Heart size={21}/></span><strong>Wunschlisten</strong><span>Spiele, die du dir merken möchtest.</span><ChevronRight size={16} className="tile-arrow"/></button>
        <button type="button" className="dashboard-tile" onClick={() => setMessage('Empfehlungen werden in einer kommenden GAMECHEST-Version ergänzt.')}><span className="dashboard-tile-icon"><Sparkles size={21}/></span><strong>Empfehlungen</strong><span>Entdecke Spiele-Tipps von Freunden.</span><ChevronRight size={16} className="tile-arrow"/></button>
        <button type="button" className="dashboard-tile" onClick={() => setActiveTab('collection')}><span className="dashboard-tile-icon"><Tags size={21}/></span><strong>Kategorien</strong><span>Ordne deine Sammlung nach Themen.</span><ChevronRight size={16} className="tile-arrow"/></button>
        <button type="button" className="dashboard-tile" onClick={() => setMessage('Dein Farbschema kannst du direkt oben im Design-Menü ändern. Weitere Einstellungen folgen.')}><span className="dashboard-tile-icon"><Settings size={21}/></span><strong>Einstellungen</strong><span>Gestalte GAMECHEST nach deinen Wünschen.</span><ChevronRight size={16} className="tile-arrow"/></button>
      </div>
    </section> : <>
      <div className="collection-back-row"><button type="button" className="back-dashboard" onClick={() => setActiveTab('dashboard')}><House size={15}/> Zur Übersicht</button></div>
      <section className="collection-heading"><div><div className="eyebrow">DEIN SPIELEREICH</div><h1>Meine <span className="lime">Sammlung</span></h1><p className="subtle">Schön, dass du wieder da bist, {session.user.user_metadata?.nickname || session.user.email?.split('@')[0] || 'Spieler'}.</p></div><div className="stat-card"><Gamepad2 size={22}/><strong>{games.length}</strong><span>Spiele</span></div></section>
      <section className="toolbar"><div className="search-box"><Search size={18}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Spiele oder Kategorien suchen …"/></div><button className="primary-button add-button" onClick={() => { if (showAdd) { setShowAdd(false); resetForm(); } else { resetForm(); setShowAdd(true); } }}><Plus size={18}/> Neues Spiel</button></section>
      <section className="collection-controls">
        <div className="filter-area">
          <div className="control-caption"><Tags size={15}/> Kategorien filtern</div>
          {allCategories.length ? <div className="category-filters">{allCategories.map(category => <button type="button" key={category} className={`filter-chip ${selectedCategories.includes(category) ? 'active' : ''}`} onClick={() => toggleCategory(category)}>{category}</button>)}</div> : <span className="subtle">Noch keine Kategorien vorhanden.</span>}
          {selectedCategories.length > 0 && <button type="button" className="clear-filters" onClick={() => setSelectedCategories([])}>Filter zurücksetzen</button>}
        </div>
        <div className="collection-tools">
          <label className="sort-control"><span><ArrowUpDown size={14}/> Sortieren</span><select value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="title-asc">Titel (A–Z)</option><option value="title-desc">Titel (Z–A)</option><option value="players-asc">Spielerzahl</option><option value="time-asc">Spieldauer</option></select></label>
          <div className="view-toggle" aria-label="Ansicht wählen"><button type="button" className={viewMode === 'grid' ? 'active' : ''} onClick={() => setViewMode('grid')} aria-label="Kachelansicht"><LayoutGrid size={17}/></button><button type="button" className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')} aria-label="Listenansicht"><List size={17}/></button></div>
        </div>
      </section>
      {showAdd && <section className="panel add-panel"><div className="panel-heading"><div><div className="eyebrow">DEINE SAMMLUNG ERWEITERN</div><h2>{editingId ? 'Spiel bearbeiten' : 'Neues Spiel hinzufügen'}</h2></div><button className="icon-button" onClick={() => { setShowAdd(false); resetForm(); }} aria-label="Schließen"><X size={19}/></button></div><form onSubmit={saveGame}>
        <label>Spieltitel<input required value={title} onChange={event => setTitle(event.target.value)} placeholder="Zum Beispiel: Catan"/></label>
        <label>Art des Spiels<select value={gameType} onChange={event => { setGameType(event.target.value as GameType); if (event.target.value !== 'expansion') setBaseGameId(''); }}><option value="base">Grundspiel</option><option value="expansion">Erweiterung</option><option value="series">Eigenständiger Teil einer Spielreihe</option></select></label>
        {gameType === 'expansion' && <label>Gehört zu welchem Grundspiel?<select required value={baseGameId} onChange={event => setBaseGameId(event.target.value)}><option value="">Grundspiel auswählen …</option>{games.filter(game => game.game_type !== 'expansion' && game.id !== editingId).map(game => <option key={game.id} value={game.id}>{game.title}</option>)}</select></label>}
        <div className="cover-tools">
          <div className="cover-tools-row"><label className="upload-cover"> <ImagePlus size={16}/> Eigenes Bild hochladen<input type="file" accept="image/*" onChange={event => void uploadCover(event.target.files?.[0])}/></label></div>
          {coverUrl && <div className="selected-cover"><img src={coverUrl} alt="Ausgewähltes Spielecover"/><span>Cover ausgewählt</span><button type="button" className="text-button" onClick={() => setCoverUrl('')}>Entfernen</button></div>}

          <label className="cover-url-label">Oder Bildadresse einfügen (optional)<input type="url" value={coverUrl} onChange={event => setCoverUrl(event.target.value)} placeholder="https://…"/></label>
        </div>
        <div className="form-grid"><label>Spieler von<input type="number" min="1" value={minPlayers} onChange={event => setMinPlayers(event.target.value)}/></label><label>Spieler bis<input type="number" min="1" value={maxPlayers} onChange={event => setMaxPlayers(event.target.value)}/></label><label>Minuten von<input type="number" min="1" value={minTime} onChange={event => setMinTime(event.target.value)}/></label><label>Minuten bis <span className="subtle inline-hint">optional</span><input type="number" min="1" value={maxTime} onChange={event => setMaxTime(event.target.value)} placeholder="Kein Höchstwert"/></label></div>
        <label>Kategorien <span className="subtle inline-hint">Mehrere Kategorien mit Komma trennen</span><input value={categoryText} onChange={event => setCategoryText(event.target.value)} placeholder="Unterwasser, Abenteuer, Familie …"/></label>
        <button className="primary-button" disabled={busy || coverBusy}><Plus size={17}/>{busy ? 'Wird gespeichert …' : editingId ? 'Änderungen speichern' : 'In meine Sammlung aufnehmen'}</button>
      </form></section>}
      <section className="games-section"><div className="section-heading"><h2>Deine Spiele</h2><span>{filtered.length} {filtered.length === 1 ? 'Spiel' : 'Spiele'}</span></div>
        {filtered.length ? <div className={`game-grid ${viewMode === 'list' ? 'list-view' : ''}`}>{filtered.map(game => <article className="game-card" key={game.collection_entry_id}><div className="game-cover">{game.cover_url ? <img src={game.cover_url} alt={`Cover von ${game.title}`} /> : <><span className="cover-die">✦</span><span className="cover-word">GAMECHEST</span></>}</div><div className="game-info"><h3>{game.title}</h3><span className="game-type-label">{game.game_type === 'expansion' ? 'Erweiterung' : game.game_type === 'series' ? 'Eigenständiger Teil einer Reihe' : 'Grundspiel'}{game.game_type === 'expansion' && game.base_game_id ? ` · ${games.find(item => item.id === game.base_game_id)?.title || 'Grundspiel'}` : ''}</span><p>{formatRange(game.min_players, game.max_players, 'Personen')} <span>·</span> {formatRange(game.min_playtime_minutes, game.max_playtime_minutes, 'Min.')}</p>{game.categories.length > 0 && <div className="chips">{game.categories.map(category => <span key={category}>{category}</span>)}</div>}<div className="game-actions"><button type="button" className="edit-game-button" onClick={() => startEdit(game)}><Pencil size={14}/> Bearbeiten</button><button type="button" className="delete-game-button" onClick={() => void deleteGame(game)} disabled={busy}><Trash2 size={14}/> Entfernen</button></div></div></article>)}</div> : <div className="empty-state"><div className="empty-icon"><LibraryBig size={28}/></div><h3>{search ? 'Nichts gefunden' : 'Deine Truhe ist noch leer.'}</h3><p>{search ? 'Versuche einen anderen Suchbegriff.' : 'Füge dein erstes Spiel hinzu und baue deine Sammlung auf.'}</p>{!search && <button className="primary-button" onClick={() => { resetForm(); setShowAdd(true); }}><Plus size={17}/> Erstes Spiel hinzufügen</button>}</div>}
      </section>
    </>}
    <div className="status-message" role="status"><CheckCircle2 size={16}/>{message}</div>
    <footer><span>GAME<span className="lime">CHEST</span></span><span>DEINE SPIELE. GUT AUFGEHOBEN.</span></footer>
  </main>;
}
