// 分頁標題：平常顯示頁名；分頁不在眼前時可以加上提醒，回來後自動恢復。
let base = document.title;
let note = '';
const paint = () => { document.title = note ? `● ${note}` : base; };

export const setTitle = (text) => {
  base = text;
  paint();
};
export function flag(text) {
  if (!document.hidden) return;
  note = text;
  paint();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !note) return;
  note = '';
  paint();
});
