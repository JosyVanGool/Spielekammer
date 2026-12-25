import { useMemo, useState } from 'react';
import { Plus, Search, LibraryBig, Sprout } from 'lucide-react';
import { supabase } from './supabase';

type Game = { id: string; title: string; min_players: number | null; max_players: number | null; min_playtime_minutes: number | null; max_playtime_minutes: number | null; categories: string[] };
const demo: Game[] = [
  { id: '1', title: 'Deep Regrets', min_players: 1, max_players: 5, min_playtime_minutes: 30, max_playtime_minutes: 60, categories: ['Unterwasser', 'Abenteuer', 'Horror'] },
  { id: '2', title: 'Lumicora', min_players: 2, max_players: 4, min_playtime_minutes: 30, max_playtime_minutes: 45, categories: ['Strategie', 'Unterwasser'] },
  { id: '3', title: 'Pacifica', min_players: 2, max_players: 2, min_playtime_minutes: 20, max_playtime_minutes: 30, categories: ['Unterwasser'] },
];
export default function App() {
  const [games, setGames] = useState(demo);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [minPlayers, setMinPlayers] = useState('2');
  const [maxPlayers, setMaxPlayers] = useState('4');
  const [minTime, setMinTime] = useState('30');
  const [maxTime, setMaxTime] = useState('60');
  const [categories, setCategories] = useState('Unterwasser');
  const [message, setMessage] = useState('Beispieldaten – noch nicht mit Supabase verbunden.');
  const filtered = useMemo(() => games.filter(g => g.title.toLowerCase().includes(search.toLowerCase())), [games, search]);

  async function addGame(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const row = {
      title: title.trim(),
      min_players: Number(minPlayers) || null,
      max_players: Number(maxPlayers) || null,
      min_playtime_minutes: Number(minTime) || null,
      max_playtime_minutes: Number(maxTime) || null
    };
    if (supabase) {
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        const { data, error } = await supabase.from('games').insert(row).select().single();
        if (error) { setMessage('Speichern fehlgeschlagen: ' + error.message); return; }
        const { error: entryError } = await supabase.from('collection_entries').insert({ game_id: data.id });
        if (entryError) { setMessage('Spieldatensatz angelegt; Sammlungseintrag fehlgeschlagen: ' + entryError.message); return; }
        setGames(old => [{...data, categories: categories.split(',').map(x=>x.trim()).filter(Boolean)}, ...old]);
        setMessage('Spiel wurde in Supabase gespeichert.');
      } else {
        setMessage('Bitte zuerst die Anmeldung ergänzen. Bis dahin zeigt die Vorschau Beispieldaten.');
      }
    } else {
      setGames(old => [{ id: crypto.randomUUID(), ...row, categories: categories.split(',').map(x=>x.trim()).filter(Boolean) }, ...old]);
      setMessage('In dieser Vorschau hinzugefügt. Für dauerhafte Speicherung Supabase verbinden.');
    }
    setTitle('');
  }

  return <main className="shell">
    <header><div className="brand"><Sprout size={22}/><span>SPIELKAMMER</span></div><span className="tag">OLIVWALD & MOOSLICHT</span></header>
    <section className="intro"><div><p className="eyebrow">DEIN SPIELEREICH</p><h1>Meine Sammlung</h1><p className="muted">Alle Spiele an einem Ort.</p></div><div className="count"><LibraryBig/><strong>{games.length}</strong><small>Spiele in dieser Vorschau</small></div></section>
    <label className="search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Spiel suchen …"/></label>
    <section className="panel"><h2><Plus size={19}/> Neues Spiel hinzufügen</h2><form onSubmit={addGame}>
      <label>Spieltitel<input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Zum Beispiel: Catan"/></label>
      <div className="fields"><label>Mindestens Spieler<input type="number" min="1" value={minPlayers} onChange={e=>setMinPlayers(e.target.value)}/></label><label>Höchstens Spieler<input type="number" min="1" value={maxPlayers} onChange={e=>setMaxPlayers(e.target.value)}/></label></div>
      <div className="fields"><label>Mindestens Minuten<input type="number" min="1" value={minTime} onChange={e=>setMinTime(e.target.value)}/></label><label>Höchstens Minuten<input type="number" min="1" value={maxTime} onChange={e=>setMaxTime(e.target.value)}/></label></div>
      <label>Kategorien (vorerst kommasepariert)<input value={categories} onChange={e=>setCategories(e.target.value)} placeholder="Unterwasser, Abenteuer, …"/></label>
      <button type="submit">Spiel hinzufügen</button>
    </form></section>
    <section className="games"><div className="section-title"><h2>Deine Spiele</h2><span>{filtered.length} Treffer</span></div><div className="grid">{filtered.map(g=><article className="game" key={g.id}><div className="cover">🎲</div><h3>{g.title}</h3><p>{g.min_players ?? '?'}–{g.max_players ?? '?'} Personen · {g.min_playtime_minutes ?? '?'}–{g.max_playtime_minutes ?? '?'} Min.</p><div className="chips">{g.categories.map(c=><span key={c}>{c}</span>)}</div></article>)}</div></section>
    <p className="notice">{message}</p>
    <footer>Ein erster Entwicklungsstand · Noch kein fertiger, veröffentlichter App-Dienst</footer>
  </main>;
}
