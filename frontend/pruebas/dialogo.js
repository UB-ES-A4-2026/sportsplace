// jsdom no implementa `showModal()` ni `close()` de <dialog>, y DialogoConfirmacion llama a `showModal()` sin `?.`.
// Para los tests de componentes que abren diálogos: abrir y cerrar solo ponen y quitan el atributo `open`, como hace
// el navegador (sin la capa modal ni la trampa del foco, que aquí no se prueban). Se importa después de dom.js.
import './dom.js';

const prototipo = window.HTMLDialogElement.prototype;
prototipo.showModal ??= function showModal() {
  this.setAttribute('open', '');
};
prototipo.close ??= function close() {
  this.removeAttribute('open');
};
