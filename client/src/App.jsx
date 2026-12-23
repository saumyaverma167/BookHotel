import { useEffect, useState } from 'react';

async function api(path, method = 'GET', body, token) {
  const res = await fetch('/api' + path, { method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) { localStorage.removeItem('user'); location.reload(); }
  if (!res.ok) throw new Error(data.message || 'Cannot reach the server');
  return data;
}
const values = e => Object.fromEntries(new FormData(e.target));

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [page, setPage] = useState('rooms');
  const [mode, setMode] = useState('login');
  const [rooms, setRooms] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [search, setSearch] = useState({ checkIn: '', checkOut: '', guests: 1 });
  const [msg, setMsg] = useState('');
  const today = new Date().toLocaleDateString('en-CA');

  const run = async fn => { setMsg(''); try { await fn(); } catch (e) { setMsg(e.message); } };
  const call = (path, method, body) => api(path, method, body, user?.token);
  const loadRooms = q => run(async () => setRooms(await call('/rooms?' + new URLSearchParams(q))));
  const loadBookings = () => run(async () => setBookings(await call('/bookings')));
  useEffect(() => { if (user) loadRooms({}); }, [user]);

  const open = p => { setPage(p); setMsg(''); if (p === 'bookings') loadBookings(); };
  const save = u => { setUser(u); u ? localStorage.setItem('user', JSON.stringify(u)) : localStorage.removeItem('user'); };

  const signIn = (e, path) => { e.preventDefault(); const v = values(e);
    run(async () => { save(await api(path, 'POST', v)); setPage('rooms'); }); };

  const book = room => {
    if (!search.checkIn || !search.checkOut) return setMsg('Choose your dates first');
    run(async () => {
      const b = await call('/bookings', 'POST', { roomId: room._id, ...search });
      await loadRooms(search);
      setMsg(`${room.name} booked. Total ₹${b.total}, pay at the hotel.`);
    });
  };

  const addRoom = e => { e.preventDefault(); const form = e.target, v = values(e);
    run(async () => { await call('/rooms', 'POST', v); form.reset(); await loadRooms({}); }); };

  const field = (key, label, type) => (
    <label>{label}<input type={type} required value={search[key]} min={type === 'date' ? today : 1}
      onChange={e => setSearch({ ...search, [key]: e.target.value })} /></label>);

  const logout = () => { save(null); setPage('rooms'); setMsg(''); };

  if (!user) return (
    <div className="welcome">
      <section className="hero">
        <b className="logo">BookHotel</b>
        <h1>Stays for every kind of trip</h1>
        <p>Hills, beaches and city breaks. Pick your dates and book in a minute.</p>
      </section>
      <section className="panel">
        <form key={mode} onSubmit={e => signIn(e, '/' + mode)}>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <div className="tabs">
            {[['login', 'Log in'], ['register', 'Sign up']].map(([m, text]) =>
              <button type="button" key={m} className={mode === m ? 'on' : ''}
                onClick={() => { setMode(m); setMsg(''); }}>{text}</button>)}
          </div>
          {msg && <p className="msg" role="alert">{msg}</p>}
          {mode === 'register' && <label>Full name<input name="name" required /></label>}
          <label>Email<input name="email" type="email" required /></label>
          <label>Password<input name="password" type="password" minLength="6" required /></label>
          <button className="primary">{mode === 'login' ? 'Log in' : 'Sign up'}</button>
        </form>
      </section>
    </div>
  );

  const admin = user.role === 'admin';
  return (<>
    <header>
      <b className="logo">BookHotel</b>
      <nav>
        <button className={page === 'rooms' ? 'on' : ''} onClick={() => open('rooms')}>Explore</button>
        <button className={page === 'bookings' ? 'on' : ''} onClick={() => open('bookings')}>{admin ? 'All bookings' : 'My trips'}</button>
        <button onClick={logout}>Log out</button>
        <span className="avatar" title={user.name}>{user.name[0].toUpperCase()}</span>
      </nav>
    </header>
    <main>
      {msg && <p className="msg" role="status">{msg}</p>}

      {page === 'rooms' && <>
        <form className="search" onSubmit={e => { e.preventDefault(); loadRooms(search); }}>
          {field('checkIn', 'Check-in', 'date')}
          {field('checkOut', 'Check-out', 'date')}
          {field('guests', 'Guests', 'number')}
          <button className="primary">Search</button>
        </form>
        <h2>Available stays</h2>
        {!rooms.length && <p>No rooms match. Try other dates or fewer guests.</p>}
        <div className="grid">
          {rooms.map(r => <article key={r._id}>
            <div className="photo">
              {r.image && <img src={r.image} alt={r.name} onError={e => e.target.remove()} />}
              <span>{r.type}</span>
            </div>
            <h3>{r.name}</h3>
            <p>{r.location || 'India'}, up to {r.capacity} guests</p>
            <div className="row">
              <span><b>₹{r.price.toLocaleString('en-IN')}</b> night</span>
              {admin
                ? <button onClick={() => run(async () => { await call('/rooms/' + r._id, 'DELETE'); await loadRooms({}); })}>Delete</button>
                : <button className="primary" onClick={() => book(r)}>Reserve</button>}
            </div>
          </article>)}
        </div>
        {admin && <form className="add" onSubmit={addRoom}>
          <h2>Add a room</h2>
          <input name="name" placeholder="Room name" required />
          <input name="location" placeholder="City" required />
          <input name="type" placeholder="Type" required />
          <input name="price" type="number" min="1" placeholder="Price per night" required />
          <input name="capacity" type="number" min="1" placeholder="Guests" required />
          <input name="image" placeholder="Photo URL (optional)" />
          <button className="primary">Add room</button>
        </form>}
      </>}

      {page === 'bookings' && <>
        <h2>{admin ? 'All bookings' : 'My trips'}</h2>
        {!bookings.length && <p>No bookings yet. Explore stays to make one.</p>}
        {bookings.map(b => <article className="trip" key={b._id}>
          <div><h3>{b.room?.name || 'Removed room'}</h3>
            <p>{b.checkIn} to {b.checkOut}{admin && `, ${b.user?.name}`}</p></div>
          <b>₹{b.total.toLocaleString('en-IN')}</b>
          <span className={'status ' + b.status}>{b.status}</span>
          {b.status === 'confirmed' && b.checkIn > today &&
            <button onClick={() => run(async () => { await call(`/bookings/${b._id}/cancel`, 'PATCH'); await loadBookings(); await loadRooms({}); })}>Cancel booking</button>}
        </article>)}
      </>}
    </main>
  </>);
}
