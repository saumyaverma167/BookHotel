# BookHotel
Hotel room booking system: React (Vite), Node.js, Express, MongoDB.

## Run (Windows)
1. Install Node.js LTS (20 or newer) and MongoDB Community Server (keep "install as service" ticked).
2. Terminal 1: `cd server`, `npm install`, `npm start`
3. Terminal 2: `cd client`, `npm install`, `npm run dev`
4. Open http://localhost:5173

Demo admin: admin@bookhotel.com / admin123

## Features
Register/login (bcrypt + JWT), date and guest search, booking, cancellation,
admin room management and booking list.

## Modules (for the report)
Authentication, room management, search, booking, admin.
Collections: users, rooms (with reserved date ranges), bookings.

## Viva points
- Overlap rule: existing.checkIn < new.checkOut AND existing.checkOut > new.checkIn.
- Double booking is prevented by one atomic findOneAndUpdate on the room.
- Limitations: no online payment; booking record and date slot are not in one transaction;
  JWT secret and admin password are demo values.
