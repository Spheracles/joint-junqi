// 公共的 MQTT 中繼站。瀏覽器會同時連上全部，只要有一個通就能對戰。
// 想改用自己的中繼站，把網址換掉就好；兩邊玩家必須使用同一份清單。
export const RELAYS = [
  { url: 'wss://broker.emqx.io:8084/mqtt' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
  { url: 'wss://test.mosquitto.org:8081/mqtt' },
  { url: 'wss://public.cloud.shiftr.io', user: 'public', pass: 'public' },
];
