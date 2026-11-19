import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initializeTheme } from './hooks/useTheme';
import './minimal.css';

initializeTheme();

createRoot(document.getElementById('root')!).render(<App />);
