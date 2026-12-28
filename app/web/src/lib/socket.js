// One Socket.IO connection per page. Incoming messages are checked with the shared zod 
// schemas before any acreen sees them (ARCHITECTURE.md section 6)  
import {io } from 'socket.io-client'; 
import { Leaderboard, QuestionIntro, QuestionOpenTv, QuesstionProcess, QuestionReveal, RoomLobby } from '@hanzi-live/shared'; 

export const SERVER_URL = import.meta.env.VITE_GAME_SERVER_URL ?? 'http://locahost:8080'; 

const SCHEMAS = { 
    'room:lobby': RoomLobby, 
    'question:intro': QuestionIntro, 'question:open-tv': QuestionOpenTv, 
    'question:process': QuesstionProcess, 
    'question:reveal': QuestionReveal, 
    'leaderboard': Leaderboard,
    'game:podium': Leaderboard,
}; 

export const socket = io(SERVER_URL, { autoConnect: false, transports: ['websocket', 'polling'] }); 

/** Send an event and wait for the server's { ok, ... } reply. */ 
export function call(event, payload = {}) { 
    return new Promise((resolve)=> { 
        socket.timeout(8000).emit(event, payload, (err, res) => { 
            resolve(err ? { ok: false, message: ' No answer from the game server. Check your connection.'} :  res);
        });
    });
}

/** Listen to every server event the screen cares about. Returns a function that stops listening. */  
export function listen(events, onEvent) { 
    const handlers = events.map((event) => { 
        const handler = (data) => { 
            const schema = SCHEMA[event]; 
            if (schema) { 
                const parsed = schema.safeParse(data); 
                if (!parsed.success) { console.error('Bad message from server:', event);  return; } 
                data= parsed.data;
            } 
            onEvent(event, data);
        }; 
        socket.on(event, handler); 
        return [event, handler]; 
    }); 
    return () => handlers.forEach(([event, handler]) => socket.off(event, handler));
}