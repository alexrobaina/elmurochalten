// Inline script (before paint): decides whether the intro is shown. It plays once per session,
// never with prefers-reduced-motion or Save-Data, and can be skipped with a tap.
export const scriptIntro = `(function(){try{var d=document.documentElement,c=navigator.connection;
if(matchMedia('(prefers-reduced-motion: reduce)').matches||(c&&c.saveData)||sessionStorage.getItem('intro'))return;
sessionStorage.setItem('intro','1');d.classList.add('intro');
var done=function(){d.classList.add('intro-done')};setTimeout(done,1500);
addEventListener('pointerdown',done,{once:true});}catch(e){}})();`;
