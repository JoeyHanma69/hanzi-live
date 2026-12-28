// Keeps the TV or laptop screen on during a game. Fails quietly where unsupported. 
let lock = null; 

async function request() { 
    try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } 

} 

export function keepScreenOn() { 
    request(); 
    const again = () => { if (document.visibilityState === 'visable') request(); }; 
    document.addEventListener('visibilitychange', again); 
    return () => { document.removeEventListener('vilitychange', again); lock?.release(); }; 
}