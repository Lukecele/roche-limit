import './style.css';
import { RocheGame } from './game';

const root = document.getElementById('app');
if (root) {
  new RocheGame(root).start();
}
