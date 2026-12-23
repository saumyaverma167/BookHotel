import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET || 'dev-only-secret';
const { Schema, model, isValidObjectId } = mongoose;

const User = model('User', new Schema({
  name: String, email: { type: String, unique: true }, password: String,
  role: { type: String, default: 'guest' } }));
const Room = model('Room', new Schema({
  name: { type: String, required: true }, location: String, image: String, type: { type: String, required: true },
  price: { type: Number, required: true, min: 1 },
  capacity: { type: Number, required: true, min: 1 },
  booked: [{ checkIn: String, checkOut: String }] }));
const Booking = model('Booking', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User' },
  room: { type: Schema.Types.ObjectId, ref: 'Room' },
  slot: Schema.Types.ObjectId, checkIn: String, checkOut: String,
  total: Number, status: { type: String, default: 'confirmed' } }, { timestamps: true }));

const app = express();
app.use(cors(), express.json());

const wrap = fn => (req, res, next) => fn(req, res).catch(next);
const fail = (res, code, message) => res.status(code).json({ message });
const today = () => new Date().toLocaleDateString('en-CA');
const validDates = (a, b) =>
  [a, b].every(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d))) && a >= today() && b > a;
// two stays overlap when each one starts before the other ends
const overlap = (checkIn, checkOut) => ({ $elemMatch: { checkIn: { $lt: checkOut }, checkOut: { $gt: checkIn } } });

const auth = role => (req, res, next) => {
  try {
    req.user = jwt.verify((req.headers.authorization || '').split(' ')[1], SECRET);
  } catch { return fail(res, 401, 'Please log in again'); }
  if (role && req.user.role !== role) return fail(res, 403, 'Admins only');
  next();
};
const session = u => ({ name: u.name, role: u.role,
  token: jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '1d' }) });

app.post('/api/register', wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !email.includes('@') || password.length < 6)
    return fail(res, 400, 'Enter a name, a valid email and a password of 6+ characters');
  if (await User.findOne({ email })) return fail(res, 409, 'Email already registered');
  res.json(session(await User.create({ name, email, password: await bcrypt.hash(password, 10) })));
}));

app.post('/api/login', wrap(async (req, res) => {
  const user = await User.findOne({ email: String(req.body.email || '').trim().toLowerCase() });
  if (!user || !(await bcrypt.compare(String(req.body.password || ''), user.password)))
    return fail(res, 401, 'Wrong email or password');
  res.json(session(user));
}));

app.get('/api/rooms', wrap(async (req, res) => {
  const checkIn = String(req.query.checkIn || ''), checkOut = String(req.query.checkOut || '');
  const filter = { capacity: { $gte: Number(req.query.guests) || 1 } };
  if (checkIn || checkOut) {
    if (!validDates(checkIn, checkOut)) return fail(res, 400, 'Choose a valid check-in and check-out');
    filter.booked = { $not: overlap(checkIn, checkOut) };
  }
  res.json(await Room.find(filter).select('-booked').sort('price'));
}));

app.post('/api/bookings', auth(), wrap(async (req, res) => {
  const { roomId } = req.body;
  const checkIn = String(req.body.checkIn), checkOut = String(req.body.checkOut);
  if (!isValidObjectId(roomId) || !validDates(checkIn, checkOut)) return fail(res, 400, 'Choose valid dates');
  const slot = new mongoose.Types.ObjectId();
  // check and reserve in ONE atomic update, so two users cannot book the same dates
  const room = await Room.findOneAndUpdate(
    { _id: roomId, booked: { $not: overlap(checkIn, checkOut) } },
    { $push: { booked: { _id: slot, checkIn, checkOut } } });
  if (!room) return fail(res, 409, 'Room is no longer available for these dates');
  const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
  res.json(await Booking.create({ user: req.user.id, room: roomId, slot, checkIn, checkOut, total: nights * room.price }));
}));

app.get('/api/bookings', auth(), wrap(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { user: req.user.id };
  res.json(await Booking.find(filter).populate('room', 'name').populate('user', 'name').sort('-createdAt'));
}));

app.patch('/api/bookings/:id/cancel', auth(), wrap(async (req, res) => {
  const b = isValidObjectId(req.params.id) && await Booking.findById(req.params.id);
  if (!b || (req.user.role !== 'admin' && String(b.user) !== req.user.id)) return fail(res, 404, 'Booking not found');
  b.status = 'cancelled';
  await b.save();
  await Room.updateOne({ _id: b.room }, { $pull: { booked: { _id: b.slot } } });
  res.json(b);
}));

app.post('/api/rooms', auth('admin'), wrap(async (req, res) => {
  const { name, location, image, type, price, capacity } = req.body;
  res.json(await Room.create({ name, location, image, type, price, capacity }));
}));

app.delete('/api/rooms/:id', auth('admin'), wrap(async (req, res) => {
  if (!isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid room');
  if (await Booking.exists({ room: req.params.id, status: 'confirmed', checkOut: { $gt: today() } }))
    return fail(res, 409, 'Cancel its upcoming bookings first');
  await Room.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
}));

app.use((err, req, res, next) => {
  console.error(err);
  fail(res, err.name === 'ValidationError' ? 400 : 500,
    err.name === 'ValidationError' ? 'Check the form values' : 'Something went wrong on the server');
});

await mongoose.connect(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/bookhotel_v2');
// first run: create demo admin and rooms
if (!(await User.exists({ role: 'admin' })))
  await User.create({ name: 'Admin', email: 'admin@bookhotel.com', password: await bcrypt.hash('admin123', 10), role: 'admin' });
if (!(await Room.countDocuments()))
  await Room.create([
    { name: 'Lakeview Room', location: 'Nainital', type: 'Standard', price: 1800, capacity: 2, image: '/rooms/1.jpg' },
    { name: 'Heritage Suite', location: 'Jaipur', type: 'Suite', price: 4200, capacity: 3, image: '/rooms/2.jpg' },
    { name: 'Sea Breeze Villa', location: 'Goa', type: 'Villa', price: 6500, capacity: 6, image: '/rooms/3.jpg' },
    { name: 'Pine Cottage', location: 'Manali', type: 'Cottage', price: 2600, capacity: 4, image: '/rooms/4.jpg' },
    { name: 'Riverside Deluxe', location: 'Rishikesh', type: 'Deluxe', price: 2900, capacity: 3, image: '/rooms/5.jpg' },
    { name: 'City Studio', location: 'Lucknow', type: 'Standard', price: 1500, capacity: 2, image: '/rooms/6.jpg' }]);
app.listen(5000, () => console.log('API on http://localhost:5000'));
