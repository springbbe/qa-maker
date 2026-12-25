/* Bộ icon nét của QA Maker: window.icon('ten') → chuỗi <svg>. Lưới 24×24, màu theo currentColor. */
(function () {
  'use strict';
  const P = {
    // Điều hướng
    library: '<path d="M5 4v16M10 4v16"/><path d="m14.5 5.2 4.8 14"/><path d="M3 20h18"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    samples: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10.500 13h5M10.500 17h5"/>',
    left: '<path d="m14.500 6-6 6 6 6"/>',
    right: '<path d="m9.500 6 6 6-6 6"/>',
    down: '<path d="m6 9.500 6 6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.500 6h.01M4.500 12h.01M4.500 18h.01"/>',
    // Giao diện
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400"/>',
    moon: '<path d="M19.500 14.200A8 8 0 0 1 9.800 4.500a8 8 0 1 0 9.700 9.700z"/>',
    auto: '<rect x="3" y="4.500" width="18" height="12" rx="1.500"/><path d="M8.500 20.500h7M12 16.500v4"/>',
    // Hành động
    copy: '<rect x="8.500" y="8.500" width="11.500" height="11.500" rx="1.500"/><path d="M15.500 8.500V5.500A1.500 1.500 0 0 0 14 4H5.500A1.500 1.500 0 0 0 4 5.500V14a1.500 1.500 0 0 0 1.500 1.500h3"/>',
    download: '<path d="M12 4v11M7 10.500l5 5 5-5M4.500 20h15"/>',
    upload: '<path d="M12 16V5M7 9.500l5-5 5 5M4.500 20h15"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m12.500 7.500 4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3"/><path d="M7 14h10v6H7z"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.500-5.800"/><path d="M20 3.500V8h-4.500"/>',
    shuffle: '<path d="M4 7h3.500l9 10H20M4 17h3.500l2.700-3M13.800 10l2.700-3H20"/><path d="m17.500 4.500 2.500 2.500-2.500 2.500M17.500 14.500 20 17l-2.500 2.500"/>',
    eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
    star: '<path d="m12 4 2.500 5.100 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z"/>',
    flag: '<path d="M6 21V4M6 5h12l-2.500 4L18 13H6"/>',
    filter: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    // Trạng thái
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8h.01"/>',
    warn: '<path d="M12 4 2.800 19.500h18.400z"/><path d="M12 10v4.500M12 17h.01"/>',
    image: '<rect x="3.500" y="5" width="17" height="14" rx="1.500"/><path d="m4 16 4.500-4.500 4 4 2.500-2.500 5 4.500"/><path d="M15.500 9h.01"/>',
    // Chế độ ôn tập
    flashcard: '<rect x="3.500" y="8" width="13" height="11" rx="1.500"/><path d="M7.500 5h11A1.500 1.500 0 0 1 20 6.500V15"/>',
    practice: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 20h7"/>',
    exam: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 9.500v4l2.500 2M9.500 3h5"/>',
    srs: '<path d="M4 12a8 8 0 0 1 14-5.300L20 9M20 12a8 8 0 0 1-14 5.300L4 15"/><path d="M20 4.500V9h-4.500M4 19.500V15h4.500"/>',
    write: '<rect x="2.500" y="6" width="19" height="12" rx="1.500"/><path d="M6.500 10h.01M10.200 10h.01M13.800 10h.01M17.500 10h.01M8 14h8"/>',
    lightning: '<path d="M13 3 5 13.500h6L10.500 21 19 10.500h-6z"/>',
    match: '<circle cx="6" cy="7" r="2.500"/><circle cx="18" cy="17" r="2.500"/><path d="M8.500 7H13a2 2 0 0 1 2 2v0M15.500 17H11a2 2 0 0 1-2-2v0"/><path d="m15 9-6 6"/>',
    wrong: '<circle cx="12" cy="12" r="8.500"/><path d="m9 9 6 6M15 9l-6 6"/>',
    browse: '<path d="M12 6.500C10 5 7 4.500 3.500 4.500v14c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2v-14c-3.500 0-6.500.5-8.500 2zM12 6.500v14"/>',
    stats: '<path d="M4 20h16M7 16v-4M12 16V6M17 16V9"/>',
  };
  window.icon = (name, cls) => `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
})();
