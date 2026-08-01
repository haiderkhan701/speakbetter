import { broadcast } from '../../../lib/signaling';
import { NextResponse } from 'next/server';

export async function POST(request) {
  try {
    const message = await request.json();
    if (!message || !message.room) {
      return NextResponse.json({ error: "Missing room in message" }, { status: 400 });
    }
    broadcast(message.room, message);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  }
}
