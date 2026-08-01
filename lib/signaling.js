export const rooms = global.speakbetterRooms || new Map();
if (process.env.NODE_ENV !== 'production') global.speakbetterRooms = rooms;

export function broadcast(room, message) {
  const clients = rooms.get(room);
  if (!clients) return;
  const payload = `data: ${JSON.stringify(message)}\n\n`;
  clients.forEach((controller, id) => {
    if (id !== message.from) {
      try {
        controller.enqueue(new TextEncoder().encode(payload));
      } catch (err) {
        console.error("Error broadcasting to", id, err);
      }
    }
  });
}
