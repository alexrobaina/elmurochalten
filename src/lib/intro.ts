// Script en línea (antes de pintar): decide si se muestra la intro. Se ve una vez por sesión,
// nunca con prefers-reduced-motion ni Save-Data, y se puede saltear con un toque.
export const scriptIntro = `(function(){try{var d=document.documentElement,c=navigator.connection;
if(matchMedia('(prefers-reduced-motion: reduce)').matches||(c&&c.saveData)||sessionStorage.getItem('intro'))return;
sessionStorage.setItem('intro','1');d.classList.add('intro');
var fin=function(){d.classList.add('intro-done')};setTimeout(fin,1500);
addEventListener('pointerdown',fin,{once:true});}catch(e){}})();`;
