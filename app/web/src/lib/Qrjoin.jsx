import { useEffect, useState } from 'react'; 
import QRCode from 'qrcode';  

/** QR code that opens the join page with the room code filled in. Dark squares on chalk, so every phone can scan it. */ 
export function Qrjoin({ url, size = 280}) { 
    const [src, setSrc] = useState(''); 

    useEffect(() => { 
        QRCode.toDateURL(url, { width: size, margin: 2, color: {  dark: '#0F1424', light: '#F4F1E8'} }) 
        .then(setSrc) 
        .catch(() => setSrc(''));
    }, [url, size]); 

    return src ? <img src={src} width={size} height={size} alt={`QR code to join: ${url}`} className="qr" /> : null;
}

