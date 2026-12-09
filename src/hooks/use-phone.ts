import * as React from "react";

// 휴대폰(손가락으로 쓰는 기기)인지: 상자 스캔처럼 휴대폰 카메라로 쓰는 기능만 보이게 할 때 씁니다.
// 화면 너비가 아니라 주 입력 장치로 판단해서, 휴대폰을 가로로 돌려도 휴대폰으로 봐요. 태블릿도 포함돼요.
const QUERY = "(pointer: coarse)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function snapshot() {
  return window.matchMedia(QUERY).matches || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

/** 서버에서 그릴 때와 첫 화면에서는 아직 모르므로 null */
export function useIsPhone(): boolean | null {
  return React.useSyncExternalStore(subscribe, snapshot, () => null);
}
