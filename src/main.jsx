import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './style.css';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const demoBooks = [
  { id:'d1', title:'Fourth Wing', author:'Rebecca Yarros', pages:608, genre:'Fantasy', status:'lu', rating:5, finished_on:'2026-01-18', cover_url:'', notes:'' },
  { id:'d2', title:'Iron Flame', author:'Rebecca Yarros', pages:768, genre:'Fantasy', status:'lu', rating:4, finished_on:'2026-02-12', cover_url:'', notes:'' },
  { id:'d3', title:'Beasts of the Briar', author:'Elizabeth Helen', pages:512, genre:'Romantasy', status:'en_cours', rating:null, finished_on:null, cover_url:'', notes:'' }
];

function App() {
  const [session, setSession] = useState(null);
  const [books, setBooks] = useState([]);
  const [tab, setTab] = useState('bibliotheque');
  const [loading, setLoading] = useState(Boolean(supabase));
  const [email, setEmail] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('tous');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyBook());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  function emptyBook(){ return { title:'', author:'', pages:'', genre:'', status:'a_lire', rating:'', started_on:'', finished_on:'', cover_url:'', notes:'' }; }

  useEffect(() => {
    if (!supabase) { setBooks(demoBooks); setLoading(false); return; }
    supabase.auth.getSession().then(({data}) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!supabase || !session) return;
    let active = true;
    setLoading(true);
    supabase.from('books').select('*').order('created_at', {ascending:false}).then(({data,error}) => {
      if (!active) return;
      if (error) setNotice('Impossible de charger la bibliothèque.');
      else setBooks(data || []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [session]);

  const filtered = useMemo(() => books.filter(b => {
    const matches = (b.title+' '+b.author+' '+(b.genre||'')).toLowerCase().includes(search.toLowerCase());
    return matches && (filter === 'tous' || b.status === filter);
  }), [books, search, filter]);

  const finished = books.filter(b => b.status === 'lu');
  const pagesRead = finished.reduce((sum,b) => sum + Number(b.pages || 0), 0);
  const average = finished.filter(b => b.rating).length
    ? (finished.reduce((sum,b) => sum + Number(b.rating || 0),0) / finished.filter(b => b.rating).length).toFixed(1) : '—';

  async function signIn(e) {
    e.preventDefault(); setAuthMessage('');
    if (!supabase) return;
    const {error} = await supabase.auth.signInWithOtp({ email, options:{ emailRedirectTo:window.location.origin } });
    setAuthMessage(error ? error.message : 'Un lien de connexion vient de t’être envoyé par e-mail.');
  }
  async function signOut(){ await supabase?.auth.signOut(); setBooks([]); }

  function openAdd(){ setEditing(null); setForm(emptyBook()); setShowForm(true); }
  function openEdit(book){ setEditing(book); setForm({...book, pages:book.pages ?? '', rating:book.rating ?? ''}); setShowForm(true); }

  async function saveBook(e) {
    e.preventDefault(); setSaving(true); setNotice('');
    const payload = {...form, pages:form.pages === '' ? null : Number(form.pages), rating:form.rating === '' ? null : Number(form.rating), user_id:session?.user?.id};
    if (!supabase) {
      if (editing) setBooks(prev => prev.map(b => b.id === editing.id ? {...payload,id:editing.id} : b));
      else setBooks(prev => [{...payload,id:crypto.randomUUID()}, ...prev]);
      setNotice('Livre enregistré dans cette démonstration. Configure la base en ligne pour conserver tes données.');
    } else {
      const query = editing
        ? supabase.from('books').update(payload).eq('id',editing.id).select().single()
        : supabase.from('books').insert(payload).select().single();
      const {data,error} = await query;
      if (error) setNotice('Enregistrement impossible : '+error.message);
      else { setBooks(prev => editing ? prev.map(b => b.id === editing.id ? data : b) : [data,...prev]); setShowForm(false); }
    }
    setSaving(false);
    if (!supabase) setShowForm(false);
  }
  async function deleteBook(book) {
    if (!window.confirm('Supprimer ce livre de ta bibliothèque ?')) return;
    if (supabase) {
      const {error} = await supabase.from('books').delete().eq('id',book.id);
      if (error) { setNotice('Suppression impossible.'); return; }
    }
    setBooks(prev => prev.filter(b => b.id !== book.id));
  }

  if (supabase && !session) return <main className="auth-page"><div className="auth-card"><div className="brand-mark">L.</div><p className="eyebrow">TON ESPACE PERSONNEL</p><h1>Retrouve le fil<br/>de tes lectures.</h1><p className="muted">Un carnet simple et privé pour garder une trace de chaque livre.</p><form onSubmit={signIn} className="auth-form"><label htmlFor="email">Adresse e-mail</label><input id="email" type="email" required placeholder="toi@exemple.fr" value={email} onChange={e=>setEmail(e.target.value)}/><button className="primary full" type="submit">Recevoir mon lien de connexion</button></form>{authMessage && <p className="feedback">{authMessage}</p>}<p className="tiny muted">Connexion privée par lien e-mail. Aucun mot de passe à retenir.</p></div></main>;

  return <div className="app-shell">
    <header className="topbar"><a className="wordmark" href="#" onClick={e=>{e.preventDefault();setTab('bibliotheque')}}><span className="brand-mark small">L.</span><span>lectures</span></a><div className="top-actions"><span className="privacy"><span className="privacy-dot"/> privé</span>{session && <button className="icon-button" onClick={signOut} aria-label="Se déconnecter" title="Se déconnecter">↗</button>}</div></header>
    <main className="main-content">
      <section className="welcome"><div><p className="eyebrow">{new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date()).toUpperCase()}</p><h1>{tab==='bibliotheque'?'Ma bibliothèque':tab==='statistiques'?'Mes statistiques':'Mon espace'}</h1><p className="muted">{tab==='bibliotheque'?'Tous tes livres, au même endroit.':tab==='statistiques'?'Un aperçu de ton année de lecture.':'Tes préférences et ton espace personnel.'}</p></div>{tab==='bibliotheque' && <button className="primary add-top" onClick={openAdd}><span>＋</span> Ajouter</button>}</section>

      {notice && <div className="notice" role="status">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {loading ? <div className="empty-state">Chargement de ta bibliothèque…</div> : tab==='bibliotheque' ? <>
        <section className="stats-strip"><div><strong>{books.length}</strong><span>livres</span></div><div><strong>{pagesRead.toLocaleString('fr-FR')}</strong><span>pages lues</span></div><div><strong>{average}{average!=='—'?' / 5':''}</strong><span>note moyenne</span></div></section>
        <div className="toolbar"><div className="searchbox"><span>⌕</span><input aria-label="Rechercher" placeholder="Titre, auteur…" value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="Filtrer les livres" value={filter} onChange={e=>setFilter(e.target.value)}><option value="tous">Tous</option><option value="lu">Lus</option><option value="en_cours">En cours</option><option value="a_lire">À lire</option></select></div>
        {filtered.length ? <div className="book-list">{filtered.map(book=><article className="book-row" key={book.id} onClick={()=>openEdit(book)}><div className="cover">{book.cover_url ? <img src={book.cover_url} alt=""/> : <div className="cover-placeholder"><span>{book.title?.slice(0,1).toUpperCase()}</span></div>}</div><div className="book-info"><h2>{book.title}</h2><p>{book.author}</p><div className="book-meta"><span>{book.pages ? book.pages+' p.' : 'Pages —'}</span><i>·</i><span>{book.status==='lu'?'Lu':book.status==='en_cours'?'En cours':'À lire'}</span></div></div><div className="book-side">{book.rating ? <span className="rating">★ {book.rating}/5</span> : <span className="chevron">›</span>}</div></article>)}</div> : <div className="empty-state"><div className="empty-icon">▤</div><h2>{search?'Aucun résultat':'Ta bibliothèque commence ici.'}</h2><p className="muted">{search?'Essaie avec un autre titre ou auteur.':'Ajoute ton premier livre pour commencer à suivre tes lectures.'}</p>{!search && <button className="primary" onClick={openAdd}>Ajouter un livre</button>}</div>}
      </> : tab==='statistiques' ? <section className="dashboard"><div className="metric-grid"><div className="metric-card"><span>Livres terminés</span><strong>{finished.length}</strong><small>depuis le début</small></div><div className="metric-card"><span>Pages lues</span><strong>{pagesRead.toLocaleString('fr-FR')}</strong><small>au total</small></div><div className="metric-card"><span>En cours</span><strong>{books.filter(b=>b.status==='en_cours').length}</strong><small>livres ouverts</small></div><div className="metric-card"><span>Note moyenne</span><strong>{average}{average!=='—'?' / 5':''}</strong><small>sur tes livres notés</small></div></div><div className="panel"><div className="panel-heading"><h2>Lectures terminées</h2><span>{new Date().getFullYear()}</span></div>{Array.from({length:12},(_,i)=>{const month=i;const count=finished.filter(b=>b.finished_on && new Date(b.finished_on+'T12:00:00').getFullYear()===new Date().getFullYear() && new Date(b.finished_on+'T12:00:00').getMonth()===month).length;return <div className="bar-row" key={month}><span>{new Intl.DateTimeFormat('fr-FR',{month:'short'}).format(new Date(2026,month,1))}</span><div className="bar-track"><div className="bar-fill" style={{width:(count?Math.max(4,count/Math.max(1,...Array.from({length:12},(_,j)=>finished.filter(b=>b.finished_on && new Date(b.finished_on+'T12:00:00').getFullYear()===new Date().getFullYear() && new Date(b.finished_on+'T12:00:00').getMonth()===j).length))*100):0)+'%'}}/></div><b>{count}</b></div>})}{!finished.some(b=>b.finished_on) && <p className="muted tiny">Ajoute des dates de fin pour voir tes lectures par mois.</p>}</div></section> : <section className="panel profile-panel"><div className="profile-avatar">L.</div><h2>Ton carnet de lecture</h2><p className="muted">Un espace personnel, rien qu’à toi.</p>{session && <p className="account-email">{session.user.email}</p>}<div className="profile-line"><span>Livres enregistrés</span><strong>{books.length}</strong></div><div className="profile-line"><span>Stockage</span><strong>{supabase?'En ligne':'Démonstration'}</strong></div>{session && <button className="secondary full" onClick={signOut}>Se déconnecter</button>}</section>}
    </main>
    <nav className="bottom-nav" aria-label="Navigation principale"><button className={tab==='bibliotheque'?'active':''} onClick={()=>setTab('bibliotheque')}><span>▤</span><small>Bibliothèque</small></button><button className={tab==='statistiques'?'active':''} onClick={()=>setTab('statistiques')}><span>▥</span><small>Statistiques</small></button><button className={tab==='profil'?'active':''} onClick={()=>setTab('profil')}><span>○</span><small>Mon espace</small></button></nav>
    {showForm && <div className="modal-backdrop" onClick={()=>setShowForm(false)}><section className="book-modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><p className="eyebrow">{editing?'MODIFIER':'NOUVEAU LIVRE'}</p><h2>{editing?'Modifier le livre':'Ajouter un livre'}</h2></div><button className="icon-button" onClick={()=>setShowForm(false)} aria-label="Fermer">×</button></div><form onSubmit={saveBook} className="book-form"><label>Titre<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Titre du livre"/></label><label>Auteur<input value={form.author} onChange={e=>setForm({...form,author:e.target.value})} placeholder="Nom de l’auteur"/></label><div className="form-grid"><label>Nombre de pages<input type="number" min="0" value={form.pages} onChange={e=>setForm({...form,pages:e.target.value})} placeholder="Ex. 420"/></label><label>Genre<input value={form.genre||''} onChange={e=>setForm({...form,genre:e.target.value})} placeholder="Fantasy, roman…"/></label></div><div className="form-grid"><label>Statut<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="a_lire">À lire</option><option value="en_cours">En cours</option><option value="lu">Lu</option></select></label><label>Note / 5<select value={form.rating??''} onChange={e=>setForm({...form,rating:e.target.value})}><option value="">Pas de note</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label></div><div className="form-grid"><label>Commencé le<input type="date" value={form.started_on||''} onChange={e=>setForm({...form,started_on:e.target.value})}/></label><label>Terminé le<input type="date" value={form.finished_on||''} onChange={e=>setForm({...form,finished_on:e.target.value})}/></label></div><label>Couverture (URL, facultatif)<input type="url" value={form.cover_url||''} onChange={e=>setForm({...form,cover_url:e.target.value})} placeholder="https://…"/></label><label>Impressions / notes<textarea rows="3" value={form.notes||''} onChange={e=>setForm({...form,notes:e.target.value})} placeholder="Ce que tu as pensé de ce livre…"/></label><div className="modal-actions">{editing && <button type="button" className="danger-link" onClick={()=>deleteBook(editing)}>Supprimer</button>}<button type="button" className="secondary" onClick={()=>setShowForm(false)}>Annuler</button><button className="primary" type="submit" disabled={saving}>{saving?'Enregistrement…':'Enregistrer'}</button></div></form></section></div>}
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
