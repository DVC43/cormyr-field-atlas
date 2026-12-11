const iconPaths = {
 map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>',
 book:'<path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H20v17H7.5A3.5 3.5 0 0 0 4 22zm0 16A3.5 3.5 0 0 1 7.5 18H20M8 6h7"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/>',
 layers:'<path d="m2 8 10-5 10 5-10 5zm1 5 9 5 9-5m-18 5 9 4 9-4"/>',
 mountain:'<path d="m2 19 7-12 4 7 3-5 6 10zM6.5 11.5 9 13l2-2"/>',
 route:'<circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="7" r="2.5"/><path d="M7.5 17H12a3 3 0 0 0 0-6h-1a2 2 0 0 1 0-4h5.5"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
 forest:'<path d="m8 3-5 7h3l-4 6h12l-4-6h3zM8 16v4m8-16 4 7h-2l4 6h-7m1 0v3"/>',
 contour:'<path d="M2 19c4 1 6-1 7-6S13 4 21 4M2 14c2 1 3-1 4-5s5-7 10-7M5 22c5 0 7-4 8-8s3-6 9-6m-10 14c3-2 3-4 4-7s2-3 6-3"/>',
 water:'<path d="M2 8q3 3 6 0t6 0 6 0m-18 5q3 3 6 0t6 0 6 0m-18 5q3 3 6 0t6 0 6 0"/>',
 road:'<path d="m2 19 8-8 3 1 8-9M4 21l8-8 3 1 8-9"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',minus:'<path d="M5 12h14"/>',
 fit:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
 crosshair:'<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
 rotateL:'<path d="M3 10a9 9 0 1 1 2 9M3 4v6h6"/>',rotateR:'<path d="M21 10a9 9 0 1 0-2 9m2-15v6h-6"/>',
 x:'<path d="m6 6 12 12M18 6 6 18"/>',back:'<path d="m13 5-7 7 7 7M7 12h14"/>',
 sliders:'<path d="M3 6h7m5 0h6M3 12h3m5 0h10M3 18h11m5 0h2"/><circle cx="12.5" cy="6" r="2.5"/><circle cx="8.5" cy="12" r="2.5"/><circle cx="16.5" cy="18" r="2.5"/>',
 check:'<path d="m4 12 5 5L20 6"/>', link:'<path d="m9 15 6-6m-6 3-1 1a3.5 3.5 0 0 0 5 5l3-3m-1-3 1-1a3.5 3.5 0 0 0-5-5L8 9"/>',
 walk:'<circle cx="13" cy="4" r="2"/><path d="m8 21 3-8 4 3 2 5m-4-14-3 5-4 1m7-6 2 4 4 1"/>',
 undo:'<path d="M3 10h11a6 6 0 1 1 0 12M3 10l6-6m-6 6 6 5"/>',
 chevron:'<path d="m9 5 7 7-7 7"/>', hand:'<path d="M5 12V8a1.5 1.5 0 0 1 3 0V5a1.5 1.5 0 0 1 3 0V4a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v5l1-1c2-1 3 0 2 2l-3 7a4 4 0 0 1-4 2H9c-2 0-3-2-4-4l-2-4a1.5 1.5 0 0 1 2-1Z"/>',
 save:'<path d="M4 3h14l3 3v15H3V3ZM7 3v6h10V3M7 21v-8h10v8"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
 edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/>',
 flag:'<path d="M5 21V3m0 1c5-4 9 4 15 0l-3 5 3 3c-6 4-10-4-15 0"/>'
};
window.atlasIcon=(id)=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+(iconPaths[id]||'')+'</svg>';
document.querySelectorAll('[data-icon]').forEach(e=>e.replaceWith(document.createRange().createContextualFragment(atlasIcon(e.dataset.icon))));
