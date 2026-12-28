# Bubble

Ứng dụng độc lập viết mới hoàn toàn (React Native + Expo + TypeScript),
dựa trên bản phân tích **hành vi và kiến trúc** của thể loại game
platformer freemium: khóa màn theo tiến trình, khóa volume bằng huy
chương vàng, lượt chơi hồi theo thời gian, quảng cáo rewarded hồi đầy,
và một gói Premium mua đứt mở khóa mọi thứ. Không chứa code, asset,
màn chơi hay nhận diện của bất kỳ game nào khác.

## Chạy thử

```bash
npm install
npm test          # unit test core rules + game engine (13 test)
npm run typecheck
npx expo start    # quét QR bằng Expo Go
```

## Kiến trúc

| File | Vai trò |
|---|---|
| `src/config.ts` | Mọi ngưỡng cân bằng (75 màn/5 volume, huy chương 10/25/40/55, 5 lượt, hồi 20 phút/lượt, cooldown quảng cáo). Production: ghi đè bằng Remote Config. |
| `src/core.ts` | Luật game thuần, không import React Native: khóa màn/volume, hồi lượt theo mốc thời gian tuyệt đối, trừ lượt, hồi đầy, cấp Premium, cổng quảng cáo. Test được bằng Node thuần. |
| `src/storage.ts` | Lưu save bằng AsyncStorage (openLevel, medals, lives, mốc hồi lượt, cờ premium). |
| `src/services.ts` | Ranh giới Store/Ads dạng interface + mock chạy trong Expo Go. Production thay bằng RevenueCat/expo-iap và mediation SDK mà không sửa core. |
| `src/game/levels.ts` | Sinh 75 màn gốc theo seed: chuỗi nền/bục, ngọc, gai, cua tuần tra, bục di động (volume 3+), cờ đích. Khoảng cách nhảy bị chặn trong giới hạn vật lý. |
| `src/game/engine.ts` | Engine platformer thuần, fixed-timestep 120Hz: trọng lực, lăn/nhảy (coyote time, nhảy ngắn/dài), đạp cua, gai, ngọc, checkpoint 1/3–2/3 màn, rơi nước mất tim hồi sinh tại checkpoint, huy chương theo tim + ngọc. |
| `src/components/GameScreen.tsx` | Màn chơi cuộn ngang, camera bám bóng, parallax mây/đồi, mặt trời/trăng, sóng nước, hạt hiệu ứng (ngọc, đạp cua, tiếp đất, pháo giấy thắng), squash & stretch, rung màn hình khi đau, vệt bong bóng, nút ◀ ▶ ▲ cảm ứng, HUD tim/ngọc + tắt tiếng. |
| `src/sound.ts` + `assets/sounds/` | Nhạc nền vòng lặp + 9 hiệu ứng âm thanh tự tổng hợp gốc (nhảy, tiếp đất, ngọc, đạp cua, đau, thắng, thua, mở khóa, click), phát qua expo-audio. |
| `src/app/index.tsx` | UI: chọn volume/màn, thanh lượt chơi + đếm ngược, popup hết lượt / khóa volume / Premium, dev tools (chỉ `__DEV__`). |

## Cơ chế chính

- **Khóa màn**: `openLevel` là màn cao nhất được vào; qua màn thì tăng.
- **Khóa volume**: cần huy chương vàng tích lũy 10/25/40/55 cho volume 2–5.
- **Lượt chơi**: 5 lượt, chết trừ 1; lần trừ đầu từ đầy lượt ghi mốc
  thời gian, cứ 20 phút hồi 1 lượt theo mốc đó (tắt app vẫn hồi).
- **Hết lượt**: chặn ở nút chơi/chọn màn, popup 3 lựa chọn: chờ,
  xem rewarded (hồi đầy 5 lượt), hoặc Premium.
- **Premium**: một IAP mua đứt, validate receipt trước khi cấp;
  cấp Premium chỉ làm 2 việc — mở hết màn (`openLevel = 76`) và hồi
  đầy lượt. Mọi cổng kiểm cờ `premiumUnlocked` đầu tiên nên quảng cáo,
  trừ lượt và khóa màn tự biến mất.
- **Quảng cáo interstitial**: từ màn 3, cooldown 120 giây, Premium tắt hẳn.

## Việc còn lại để phát hành thật

1. Thay mock store bằng RevenueCat hoặc expo-iap + validate receipt phía server.
2. Thay mock ads bằng mediation SDK (rewarded + interstitial).
3. Remote Config thật cho `src/config.ts`.
4. Art/âm thanh riêng, icon, listing store. Gameplay platformer thật đã có (engine + 75 màn sinh theo seed).
