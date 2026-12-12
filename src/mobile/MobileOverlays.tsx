// =========================================================
// MOBILE-ONLY REACT OVERLAYS & COMPACT TOP BUTTONS
// Separated cleanly from PC UI so PC and Mobile stay isolated.
// Note: Jump button is intentionally omitted on mobile per spec.
// =========================================================

export function MobileTopButtons() {
  return (
    <>
      <button id="btn-mobile-chat" className="hud-btn mobile-only-btn mobile-chat-btn" type="button">
        채팅
      </button>
      <button id="btn-mobile-menu" className="hud-btn mobile-only-btn mobile-menu-btn" type="button">
        메뉴
        <span id="mobile-menu-notif-badge" className="notif-count-badge hidden">0</span>
      </button>
    </>
  );
}

export function MobileOverlays() {
  return (
    <>
      {/* 모바일 전용 계층형 드릴다운 메뉴 모달 */}
      <div id="modal-mobile-menu" className="modal-backdrop hidden">
        <div className="modal-card mobile-menu-card">
          <div className="mmenu-head">
            <div className="mmenu-head-left">
              <button id="btn-mmenu-back" className="mmenu-back-btn hidden" type="button">
                &lt; 뒤로
              </button>
              <h3 id="mmenu-title">메뉴</h3>
            </div>
            <button id="btn-mmenu-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div id="mmenu-status-bar" className="mmenu-status-bar" />
          <div id="mmenu-list" className="mmenu-list" />
        </div>
      </div>

      {/* 모바일 전용 원형 가상 조이스틱 (점프 버튼 없음 · 기본 우측 하단 · 설정에서 좌측 전환 가능) */}
      <div id="mobile-touch-controls" className="mobile-touch-controls side-right">
        <div id="mobile-joystick-zone" className="mobile-joystick-zone" aria-label="이동 방향 조이스틱">
          <div className="joystick-ring">
            <span className="joy-tick up" aria-hidden="true" />
            <span className="joy-tick down" aria-hidden="true" />
            <span className="joy-tick left" aria-hidden="true" />
            <span className="joy-tick right" aria-hidden="true" />
            <div id="mobile-joystick-knob" className="joystick-knob" />
          </div>
        </div>
      </div>
    </>
  );
}
