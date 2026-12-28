# Security News Short Example (보안 뉴스 쇼츠 데모)

이 예제는 FrilRemotion 코어만 사용하여 **세로형(9:16, 1080×1920, 30fps, 약 35초)** 한국어 보안 대응 쇼츠를 제작하는 완전한 데모입니다.

> **안내 (교육용 가상 사례)**  
> 이 예제는 실제 발생한 특정 사건을 다루지 않으며, 확인되지 않은 피해 규모나 과장된 표현 없이 **보안 대응 습관(공식 경로 접속, 패스키/2FA, 세션 점검)**을 설명하는 교육용 가상 시나리오입니다.

## 포함된 파일

- `project.json`: 외부 API 키 없이 바로 검증·렌더링 가능한 프로젝트 JSON (명시적 자막 + 효과음 바인딩 + 배경 앰비언트 포함)
- `assets/shield-passkey.svg`: 원본 MIT 벡터 일러스트
- `assets/phishing-flow.svg`: 원본 MIT 흐름도 일러스트
- `assets/chime.wav`, `assets/alert.wav`, `assets/bgm-ambient.wav`: 원본 MIT 합성 테스트 오디오

## 실행 방법 (외부 API 키 불필요)

```sh
# 1. 프로젝트 검증
npm run example:validate

# 2. MP4 + PNG 썸네일 + SRT + VTT 렌더링 (장면 전환 스와이프 효과음 + BGM 포함)
npm run example:render

# 3. macOS 내장 한국어 음성(Yuna) + 넘기기 효과음 + BGM 자동 덕킹 렌더링 (macOS 전용, API 키 불필요)
npm run example:render:macos

# 다른 macOS 한국어 음성을 쓰고 싶을 때 (예: Eddy, Flo, Reed, Sandy, Shelley)
npm run video:render -- examples/security-news/project-macos-voice.json \
  --tts-provider macos-say --tts-voice Eddy \
  --output out/security-news-eddy.mp4 --concurrency 1 --overwrite

# 4. 3초 GIF 미리보기 생성
npm run video:gif -- examples/security-news/project.json --start-frame 0 --end-frame 75 --fps 10 --width 480 --output out/security-news-preview.gif --overwrite

# 5. 특정 타임스탬프 PNG 썸네일 추출
npm run video:thumbnail -- examples/security-news/project.json --timestamp 15 --output out/security-news-thumb.png --overwrite
```

## 음성 내레이션 연결 방법

1. **준비된 로컬 음성 파일 연결**: 각 scene의 `narration`에 `"audio": "assets/scene1.wav"`를 추가하면 측정된 음성 길이에 맞춰 장면 길이가 자동 결정됩니다.
2. **macOS 로컬 무료 음성 (옵션)**: `narration.text`가 있는 프로젝트에서 `--tts-provider macos-say`를 지정합니다.
3. **유료 Google Cloud TTS (명시적 옵트인)**: `.env` 또는 셸 환경에 `GOOGLE_TTS_API_KEY`를 설정한 뒤 `--tts-provider google-cloud --max-tts-characters 600`처럼 문자 예산을 함께 지정합니다.

## 결과 확인

렌더링 완료 후 CLI가 출력하는 JSON 리포트에서 `width`, `height`, `fps`, `durationSeconds`, `hasAudio`, `outputBytes`를 확인하고, `ffprobe` 또는 영상 플레이어로 재생·자막 가독성을 점검합니다.
