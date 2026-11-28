// Boot: hand the two canvases to the game and keep a handle for debugging.
// All rules, world and rendering live in game.js and the modules beside it.

import { Game } from './game.js';

const canvas = document.getElementById('game');
const hudCanvas = document.getElementById('hud');

const game = new Game({ canvas, hudCanvas });
window.crumbleIsles = game;
