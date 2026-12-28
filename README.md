# 聯合軍棋

兩種玩法的網頁暗棋遊戲：傳統《陸軍棋》，以及融合陸、海、空三軍的《陸海空聯合全域軍棋》。

**[打開就能玩](https://spheracles.github.io/joint-junqi/)**，不需要登入或安裝，電腦和手機都可以。

![聯合軍棋](img/share.jpg)

| 模式 | 棋盤 | 棋子 | 一回合 | 一局多久 |
| --- | --- | --- | --- | --- |
| **陸軍棋** | 5 欄 12 列，有公路、鐵路、行營與大本營 | 每方 25 枚 | 走一枚棋子 | 約 10 到 30 分鐘 |
| **陸海空全域** | 17×17 格，兩軍隔著一道海峽 | 每方 63 枚 | 陸、海、空軍各一道命令 | 約 40 到 80 分鐘 |

首頁與每個分頁上方都可以切換模式。以下功能兩種模式都有：

- **人機對戰**：與 11 位歷史人物風格的 AI 對弈，或請其中一位當幕僚，依它的心智模型建議你怎麼下。
- **玩家對戰**：開房間、把連結傳給朋友，對方點開就能入座；也可以兩個人共用一台裝置。
- **觀戰模式**：看線上對局、AI 示範對局，或重播自己的棋譜。
- 對戰畫面上下分割：開局時自己在下、對手在上，隨時可以按「紅藍對調」交換位置。
- 每回合限時 60 秒，時間到仍未下令記違規一次，兩次即失格。

人物台詞與棋風是依資料製作的遊戲化模擬，不是歷史人物的原話或本人意見。

## 陸軍棋採用的規則

陸軍棋各地的規則略有出入，這裡採用台灣常見的雙人暗棋，完整內容寫在遊戲概覽的「規則介紹」。各地說法不一的地方，這一版的做法是：

- 地雷炸過之後預設留在原地；開局時可以改成「同歸於盡」。
- 任何會走的棋子都可以奪旗，炸彈也可以，不必先排除全部地雷。
- 一般棋子在鐵路上只能直行，只有工兵能轉彎；兩者距離都不限。
- 行營開局時空著，待在裡面的棋子不受任何攻擊；進了大本營的棋子不能再移動。
- 司令陣亡時，軍旗的位置立即公開。

參考資料：[uptogo.com.tw 的軍棋介紹](https://uptogo.com.tw/遊戲/桌遊/軍棋/)、[chiuinan.github.io 的陸軍棋說明](http://chiuinan.github.io/game/game/intro/ch/c41/army.htm)、[維基百科 Luzhanqi](https://en.wikipedia.org/wiki/Luzhanqi)、[ancientchess.com 的 Luzhanqi 規則](https://ancientchess.com/page/play-luzhanqi.htm)。

## 線上對戰怎麼連線

這個網站沒有自己的伺服器。瀏覽器會同時連上幾個免費的公共 MQTT 中繼站，只要有一個通就能對戰。

- 每張棋桌有自己的桌號，內容用桌號推導的金鑰加密，中繼站看不到棋局。
- 每位玩家的行動都有簽章，其他人不能冒名下棋。
- 沒有伺服器裁判。雙方的棋子資料會傳到同桌與觀戰者的瀏覽器裡，只是畫面不顯示，適合與信任的朋友對弈。
- 公共中繼站不保證隨時可用。想換成自己的，改 `js/net/relays.js` 就可以；`node tools/check_relays.mjs` 可以檢查每一站是否正常。

## 在自己的電腦上開啟

純前端，沒有建置步驟，也沒有外部程式庫。需要 Node.js 22 以上：

    node tools/serve.mjs 8123

再用瀏覽器打開 http://127.0.0.1:8123/ 。

## 目錄

`index.html`、`css/`、`js/` 與 `img/` 就是整個網站，推送到 `main` 後由 GitHub Pages 自動更新。

- `js/core/`：棋盤、棋子、規則引擎、情報推理；陸軍棋的部分在 `army/`
- `js/ai/`：AI 大腦、11 位人物的權重與心智模型、佈陣、建議說明；陸軍棋的部分在 `army/`
- `js/data/`：規則文字、人物介紹、台詞、示範棋譜；陸軍棋的部分在 `army/`
- `js/net/`：線上對戰（中繼站、大廳、棋桌、棋譜編碼）。連線內容的格式有變時，把 `version.js` 的數字加一，新舊頁面才不會配對在一起
- `js/ui/`：各分頁與對局畫面。棋盤的版面在 `boards.js`，棋盤兩旁的代表人物在 `pods.js`
- `test/`：規則、情報、連線、幕僚建議與 AI 對抗測試
- `tools/`：棋盤底圖（`paint_board.py` 與 `paint_army.py`）、示範棋譜、提示範例的產生程式，本機伺服器與中繼站檢查

## 測試

    node test/rules.mjs
    node test/army.mjs
    node test/runner.mjs
    node test/net.mjs
    node test/relay.mjs
    node test/intel.mjs
    node test/random.mjs
    node test/advice.mjs 0 30 theater
    node test/advice.mjs 0 30 army
    node test/arena.mjs 12 test/set_personas.mjs
