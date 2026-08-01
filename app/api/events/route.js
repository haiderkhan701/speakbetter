import { rooms, broadcast } from '../../../lib/signaling';

export const dynamic = 'force-dynamic';

export function GET(request) {
  const { searchParams } = new URL(request.url);
  const room = searchParams.get("room");
  const id = searchParams.get("id");

  if (!room || !id) {
    return new Response("Missing room or id", { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));
      
      if (!rooms.has(room)) rooms.set(room, new Map());
      rooms.get(room).set(id, controller);
      
      request.signal.addEventListener('abort', () => {
        rooms.get(room)?.delete(id);
        if (!rooms.get(room)?.size) rooms.delete(room);
        broadcast(room, { type: "leave", from: id });
        try { controller.close(); } catch (_) {}
      });
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive"
    },
  });
}
