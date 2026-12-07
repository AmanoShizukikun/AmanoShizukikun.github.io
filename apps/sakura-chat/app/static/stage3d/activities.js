const night = (h) => h >= 23 || h < 6;

export function buildActivities(room, opts = {}) {
  const { spots, furniture } = room;
  const clipsOn = !!opts.interactionClips, C = (o) => (clipsOn ? o : {});
  const desk = spots.desk, bed = spots.bedSit, lie = spots.bedLie, shelf = spots.shelf, wardrobe = spots.wardrobe, rug = spots.stretch || spots.rug;
  const seatOut = furniture.seatAt(1), seatIn = furniture.seatAt(0.28);
  const beside = [desk.approach[0], 0, desk.approach[1]];

  const SIT = { clip: 'sit_stand', clipMask: 'body', rootY: false };
  const atDesk = [
    { in: { walk: desk.approach } },
    { in: { face: desk.yaw } },
    { in: { furn: ['chair', 1], secs: 1.1, pose: 'reach', furnDelay: 0.3 }, out: { furn: ['chair', 0], secs: 0.9, pose: 'reach' } },
    { in: { move: seatOut, yaw: desk.yaw, pose: 'sit', secs: 1.35, blend: 1.35, ...C({ ...SIT, clipFrom: 0.3, clipTo: 1.8 }) },
      out: { move: beside, yaw: desk.yaw, pose: 'stand', secs: 1.25, blend: 1.25, stand: true, ...C({ ...SIT, clipFrom: 4.0, clipTo: 5.4 }) } },
    { in: { move: seatIn, yaw: desk.yaw, secs: 0.7, furn: ['chair', 0.28] }, out: { move: seatOut, yaw: desk.yaw, pose: 'sit', secs: 0.7, blend: 0.5, furn: ['chair', 1] } },
  ];
  const LIE = { end: [0.083, -0.627], mattress: 0.5, edge: 1.6, sink: 0.02 };
  const bedTop = lie.pos[1] + 0.03, rise = Math.max(0, bedTop - LIE.mattress - LIE.sink);
  const left = [Math.cos(bed.yaw), -Math.sin(bed.yaw)], fwd = [Math.sin(bed.yaw), Math.cos(bed.yaw)];
  const lieFrom = [lie.pos[0] - left[0] * LIE.end[0] - fwd[0] * LIE.end[1], lie.pos[2] - left[1] * LIE.end[0] - fwd[1] * LIE.end[1]];
  const LIE_CLIP = { rootXZ: true, clipHold: true, clipMask: null, cut: true, clipSkirt: true };
  const intoBed = [
    { in: { walk: [lieFrom[0], bed.approach[1]] } },
    { in: { face: bed.yaw } },
    { in: { move: [lieFrom[0], rise, lieFrom[1]], yaw: bed.yaw, pose: 'stand', secs: LIE.edge, blend: 0.4, clip: 'lie_down', clipFrom: 0, clipTo: LIE.edge, ...LIE_CLIP },
      out: { move: [lieFrom[0], 0, bed.approach[1]], yaw: bed.yaw, pose: 'stand', secs: 5 - 3.4, stand: true, clip: 'get_up', clipFrom: 3.4, clipTo: 5, clipMirror: 'lie_down', ...LIE_CLIP, clipHold: false } },
    { in: { pose: 'stand', secs: 5 - LIE.edge, clip: 'lie_down', clipFrom: LIE.edge, clipTo: 5, clipFade: 0.05, clipPlant: false, ...LIE_CLIP },
      out: { pose: 'stand', secs: 3.4, clip: 'get_up', clipFrom: 0, clipTo: 3.4, clipFade: 0.05, clipPlant: false, clipMirror: 'lie_down', ...LIE_CLIP } },
  ];
  const bedside = [bed.approach[0], 0, bed.approach[1]];
  const ownBed = [
    { in: { walk: bed.approach } },
    { in: { face: bed.yaw } },
    { in: { move: bed.pos, yaw: bed.yaw, pose: 'sit', secs: 1.0, blend: 0.85 }, out: { move: bedside, yaw: bed.yaw, pose: 'stand', secs: 0.9, blend: 0.75, stand: true } },
    { in: { move: lie.pos, yaw: lie.yaw, pose: 'lie', secs: 1.5, blend: 1.3 }, out: { move: bed.pos, yaw: bed.yaw, pose: 'sit', secs: 1.3, blend: 1.1 } },
  ];
  const bedClips = !!opts.bedClips;

  return {
    laptop: {
      zh: '用筆電', when: (h) => !night(h), stages: atDesk, surface: 'chair', screen: true,
      loop: { pose: 'type', secs: [50, 110], blend: 0.6 },
      lines: ['幫主人整理的資料，已經分類好了喔。', '嗯……這個要記下來。', '今天的待辦事項，再確認一次。'],
    },
    study: {
      zh: '寫筆記', when: (h) => !night(h), stages: atDesk, surface: 'chair', lamp: true,
      loop: { pose: 'write', secs: [45, 90], blend: 0.6 },
      lines: ['這裡要畫重點……', '寫完這頁就休息。'],
    },
    read: {
      zh: '看書', when: (h) => !night(h), surface: 'chair',
      stages: [
        { in: { walk: shelf.approach } },
        { in: { face: shelf.yaw } },
        { in: { pose: 'reach', secs: 2.0, ...C({ clip: 'take_book', clipFrom: 0.8, clipTo: 2.8 }) } },
        { in: { prop: 'book' }, out: [{ walk: shelf.approach }, { face: shelf.yaw }, { pose: 'reach', secs: 1.4, ...C({ clip: 'take_book', clipFrom: 1.3, clipTo: 2.7 }) }, { prop: null }] },
        ...atDesk,
      ],
      loop: { pose: 'read', secs: [50, 120], blend: 0.7 },
      lines: ['這一段寫得真好……', '嗯嗯，原來如此。'],
    },
    tidy: {
      zh: '整理衣櫃', when: (h) => !night(h),
      stages: [
        { in: { walk: wardrobe.approach } },
        { in: { face: wardrobe.yaw } },
        { in: { furn: ['wardrobe', 1], secs: 1.5, furnDelay: 0.5, pose: 'reach', ...C({ clip: 'tidy_wardrobe', clipFrom: 0, clipTo: 1.5 }) },
          out: { furn: ['wardrobe', 0], secs: 0.9, pose: 'reach' } },
      ],
      loop: { pose: 'tidy', secs: [25, 50], blend: 0.5, ...C({ clip: 'tidy_wardrobe', clipFrom: 1.5, clipTo: 4.5, clipSeam: 0.6 }) },
      lines: ['女僕裝要掛整齊才行。', '這件該拿去洗了。'],
    },
    stretch: {
      zh: '伸展', when: (h) => !night(h),
      stages: [{ in: { walk: [rug.pos[0], rug.pos[2]] } }, { in: { face: rug.yaw } }],
      loop: { pose: 'stretch', secs: [12, 22], blend: 0.6, clip: 'stretch', clipSeam: 0.8 },
      lines: ['嗯——伸個懶腰。'],
    },
    sleep: {
      zh: '睡覺', when: night, night: true, asleep: true, surface: 'bed',
      stages: [
        ...(bedClips ? intoBed : ownBed),
        { in: { furn: ['quilt', 1], secs: 1.1, clipKeep: bedClips }, out: { furn: ['quilt', 0], secs: 0.6, clipKeep: bedClips } },
      ],
      loop: bedClips ? { pose: 'asleep', secs: [600, 1800], blend: 0.5, clipKeep: true } : { pose: 'lie', secs: [600, 1800], blend: 0.5 },
      lines: ['呼……', '晚安，主人……'],
    },
  };
}
