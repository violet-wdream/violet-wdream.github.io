export const gameTopic = 'live2d-spine';

export const markers = /** @type {const} */ (['TODO', '停更', '关服', '未标注']);

/** @param {string} heading */
export function studyMarker(heading) {
  if (/关服|停服|已跑路/.test(heading)) return '关服';
  if (/停更|懒得更|完结了/.test(heading)) return '停更';
  if (/TODO|未完待续|未完成/i.test(heading)) return 'TODO';
  return '未标注';
}
