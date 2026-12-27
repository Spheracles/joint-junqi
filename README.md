# 聯合軍棋

融合傳統《陸軍棋》與《陸海空聯合全域軍棋》v0.9 的網頁遊戲。純前端，沒有建置步驟，也沒有外部程式庫。

線上遊玩：https://spheracles.github.io/joint-junqi/

## 在自己的電腦上開啟

需要 Node.js 20.11 以上：

    node tools/serve.mjs 8123

再用瀏覽器打開 http://127.0.0.1:8123/ 。`index.html`、`css/`、`js/` 與 `img/` 就是整個網站，由 GitHub Pages 直接發佈，也可以放到任何靜態網站空間。

## 目錄

- `js/core/`：棋盤、棋子、規則引擎、情報推理
- `js/ai/`：AI 大腦、11 位人物的權重與心智模型、佈陣、建議說明
- `js/data/`：規則文字、人物介紹、台詞、示範棋譜
- `js/net/`：線上對戰（大廳、棋桌、棋譜編碼）
- `js/ui/`：各分頁與對局畫面
- `test/`：規則、情報、連線、幕僚建議與 AI 對抗測試
- `tools/`：棋盤底圖、示範棋譜、提示範例的產生程式，以及本機伺服器

## 測試

    node test/rules.mjs
    node test/net.mjs
    node test/intel.mjs
    node test/random.mjs
    node test/advice.mjs 0 30
    node test/arena.mjs 12 test/set_personas.mjs

人物台詞與棋風是依提供的資料製作的遊戲化模擬，不是歷史人物的原話或本人意見。
