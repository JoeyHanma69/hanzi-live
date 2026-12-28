import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/baloo-2/500.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import './styles/tokens.css';
import './styles/app.css';
import Host from './routes/host/Host.jsx';
import Tv from './routes/tv/Tv.jsx';
import Play from './routes/play/Play.jsx';

// Four addresses, so a plain switch is enough for now.
function App() {
  const path = window.location.pathname;
  if (path.startsWith('/host')) return <Host />;
  if (path.startsWith('/tv')) return <Tv />;
  return <Play />; // "/", "/play" and "/join?code=..."
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
