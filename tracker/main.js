import { lookUp } from './lookup.js';
import { view } from './stepper.js';

// Built pages live at /<issue>, and older links use ?issue=<issue>.
const number = new URLSearchParams(location.search).get('issue') ?? location.pathname.match(/\/(\d+)(\.html)?$/)?.[1];
const main = document.querySelector('main');
if (/^\d+$/.test(number ?? '')) {
  main.innerHTML = view(number, await lookUp(number));
} else {
  main.innerHTML = '<h1>No feature picked</h1><p>Ask the maintainer for a link to a feature.</p>';
}
