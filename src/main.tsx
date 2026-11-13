import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { initializeTheme } from './hooks/useTheme';

initializeTheme();

createRoot(document.getElementById('root')!).render(<App />);
