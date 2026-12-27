// 背景執行緒裡的節拍器，讓 relay.js 在分頁退到背景時仍能準時報平安。
setInterval(() => postMessage(0), 2000);
