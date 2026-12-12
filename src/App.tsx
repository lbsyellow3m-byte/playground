import { useEffect, useRef } from 'react';
import { initVillageApp } from './game/engine';
import { MobileOverlays, MobileTopButtons } from './mobile/MobileOverlays';

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rootRef.current || !canvasRef.current) return;
    const cleanup = initVillageApp(rootRef.current, canvasRef.current);
    return () => {
      cleanup();
    };
  }, []);

  return (
    <div ref={rootRef} className="village-root">
      {/* Isolated WebGL mount */}
      <div id="canvas-container" ref={canvasRef} />
      <div id="firebase-recaptcha-container" aria-hidden="true" />
      <div id="club-flash-overlay" className="club-flash-overlay" />
      <div id="world-fade" className="world-fade" />
      <div id="camera-flash" className="camera-flash" />
      <div id="toast-msg" className="toast-msg hidden" />

      {/* 25분 잠수(AFK) 경고 배너 (30분 도달 시 자동 퇴장) */}
      <div id="afk-warning-banner" className="afk-warning-banner hidden">
        <span id="afk-warning-text">25분 이상 움직임이 없어 곧 자동 퇴장됩니다.</span>
        <button id="btn-afk-stay" className="afk-stay-btn" type="button">계속 이용하기</button>
      </div>

      {/* 근접 상호작용, VIP 전광판/추가주문, 동승 요청/승낙 & 주변 인물 프로필 안내 팝업 */}
      <div className="prompt-stack">
        <button id="btn-vip-shoutout" className="vip-shout-btn hidden" type="button">
          <span id="vip-shoutout-btn-text">VIP 전광판 글쓰기 (남은 0회 · B키)</span>
        </button>
        <button id="vip-order-prompt" className="vip-order-prompt hidden" type="button">
          <span id="vip-order-prompt-text">Q 키: VIP 테이블 추가주문</span>
        </button>
        <button id="ride-prompt" className="ride-prompt hidden" type="button">
          <span id="ride-prompt-text" />
        </button>
        <button id="profile-prompt" className="profile-prompt hidden" type="button">
          <span id="profile-prompt-text" />
        </button>
        <button id="interact-prompt" className="interact-prompt hidden" type="button">
          <span id="interact-text" />
        </button>
      </div>

      {/* 1:1 대화 신청 수신 알림 카드 */}
      <div id="dm-request-card" className="dm-request-card hidden">
        <div className="dm-req-info">
          <strong id="dm-req-name">닉네임</strong>님이 1:1 대화를 신청했어요!
          <div id="dm-req-meta" className="dm-req-meta">25세 · 여성 · ENFP</div>
        </div>
        <div className="dm-req-actions">
          <button id="btn-dm-req-profile" className="mini-btn profile" type="button">프로필</button>
          <button id="btn-dm-accept" className="mini-btn accept" type="button">수락</button>
          <button id="btn-dm-decline" className="mini-btn decline" type="button">거절</button>
        </div>
      </div>

      {/* 입장 오버레이 (비회원 접속 / 회원 접속 구분) */}
      <div id="entry-overlay">
        <div className="entry-card">
          <div id="entry-badge" className="entry-badge">LONDON VILLAGE · PULSE &amp; NOIR</div>
          <h1 id="entry-title">런던 빌리지</h1>
          <p id="entry-desc">
            포근한 빌리지 광장에서 누구나 자유롭게 놀고,<br />
            <b>Google 클라우드 계정</b> 또는 <b>회원 접속</b>으로 코인·코디·친구 기록을 안전하게 저장해보세요!
          </p>
          <div id="entry-capacity-badge" className="entry-capacity-pill">
            실시간 접속 인원: 1 / 100명 (NPC 제외)
          </div>

          {/* 이미 로그인된 회원 재접속 영역 */}
          <div id="entry-member-resume" className="entry-resume-box hidden">
            <div className="entry-resume-info">
              <span className="entry-member-pill">회원 계정 연결됨</span>
              <span id="entry-cloud-badge" className="entry-cloud-pill hidden">클라우드 저장됨</span>
              <strong id="entry-resume-name">닉네임</strong>
              <span id="entry-resume-uid" className="entry-resume-uid">#00000</span>
            </div>
            <button id="btn-entry-member-resume" className="primary-btn entry-member-btn" type="button">
              회원 접속으로 입장하기 (사운드 ON)
            </button>
            <button id="btn-entry-switch-account" className="entry-link-btn" type="button">
              다른 계정으로 접속 / 비회원 전환
            </button>
          </div>

          {/* 비회원 / 회원 접속 선택 영역 */}
          <div id="entry-choice-grid" className="entry-choice-col">
            <div className="entry-section-card member-card">
              <div className="entry-sec-title">회원 접속 (클라우드 계정 연동 · 첫 가입 5,000 C 지급)</div>
              <div className="entry-sec-desc">어느 기기에서나 코인·코디·친구 자동 저장 · 1:1 대화 · 유료 코디/차량/VIP</div>
              <button id="btn-entry-google-login" className="google-auth-btn" type="button">
                <svg className="google-auth-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96z" />
                </svg>
                <span>Google 계정으로 로그인 (클라우드 자동 저장)</span>
              </button>
              <div className="entry-member-actions">
                <button id="btn-entry-member-login" className="primary-btn entry-login-toggle-btn" type="button">
                  휴대폰 번호 로그인
                </button>
                <button id="btn-entry-member-signup" className="primary-btn entry-signup-btn" type="button">
                  휴대폰 회원가입
                </button>
              </div>

              {/* 기존 회원 휴대폰 번호 로그인 폼 */}
              <div id="entry-login-box" className="entry-login-box hidden">
                <div className="phone-input-row">
                  <input id="login-phone" type="tel" maxLength={13} placeholder="가입한 휴대폰 번호 (010-1234-5678)" />
                  <button id="btn-login-send-otp" className="small-action-btn" type="button">인증번호</button>
                </div>
                <div id="login-otp-area" className="hidden">
                  <div id="login-otp-preview" className="otp-preview-pill hidden" />
                  <div className="phone-input-row">
                    <input id="login-otp" type="text" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리 입력" />
                    <button id="btn-login-verify" className="small-action-btn confirm" type="button">로그인</button>
                  </div>
                </div>
                <div id="login-phone-status" className="verify-status-msg hidden" />
              </div>
            </div>

            <div className="entry-divider"><span>또는</span></div>

            <button id="btn-entry-guest" className="secondary-btn entry-guest-btn" type="button">
              비회원 접속 (바로 광장 구경하기 · 사운드 ON)
            </button>
          </div>
        </div>
      </div>

      {/* 상단 HUD (깔끔하게 정리된 핵심 버튼 + 통합 메뉴 + 가이드) */}
      <header id="hud-top" className="hud-top">
        <div className="hud-left">
          <button id="btn-village-switch" className="hud-chip brand-chip village-switch-btn" type="button" title="다른 도시 빌리지로 이동">
            <strong id="brand-title">런던 빌리지</strong>
            <span className="village-switch-tag">이동</span>
          </button>
          <div className="hud-chip status-group-chip">
            <span id="player-count-display">접속 1/100</span>
          </div>
          <button id="btn-coin-wallet" className="hud-chip coin-wallet-chip" type="button" title="코인 지갑 열기">
            <span className="coin-icon" aria-hidden="true">C</span>
            <span id="coin-balance-display">가입시 5,000 C</span>
            <span id="coin-voucher-badge" className="coin-voucher-badge hidden" title="유료 상품 무료 교환권">교환권 0</span>
            <span id="coin-plus-badge" className="coin-plus-badge hidden">지갑</span>
          </button>
          <button id="my-uid-badge" className="hud-chip uid-chip hidden" type="button" title="클릭하여 내 코드 복사">
            ID <span id="my-uid-text">#00000</span>
          </button>
        </div>

        <div className="hud-right">
          <button id="btn-login" className="hud-btn login-btn" type="button">
            로그인
          </button>
          <button id="btn-auth" className="hud-btn auth-btn" type="button">
            <span id="auth-label">회원가입</span>
          </button>
          <button id="btn-open-customizer" className="hud-btn accent-btn" type="button">스타일 샵</button>
          <button id="btn-open-garage" className="hud-btn accent-sky-btn" type="button">VIP 차고</button>

          <div className="hud-menu-wrap">
            <button id="btn-menu-toggle" className="hud-btn menu-toggle-btn" type="button" aria-expanded="false">
              메뉴
              <span id="menu-notif-badge" className="notif-count-badge hidden">0</span>
            </button>
            <div id="hud-menu-popover" className="hud-menu-popover hidden">
              <div className="menu-group-label">소셜</div>
              <button id="btn-friends" className="menu-item-btn" type="button">
                <span>친구 목록 · 요청함</span>
                <span id="btn-friends-badge" className="notif-count-badge inline hidden">0</span>
              </button>
              <button id="btn-dm-list" className="menu-item-btn" type="button">1:1 대화목록</button>
              <button id="btn-blocklist" className="menu-item-btn" type="button">차단 관리</button>
              <div className="menu-divider" />
              <div className="menu-group-label">편의 &amp; 화면</div>
              <button id="btn-camera" className="menu-item-btn" type="button">3인칭 시점</button>
              <button id="btn-snapshot" className="menu-item-btn" type="button">기념 스냅샷</button>
              <button id="btn-sound" className="menu-item-btn" type="button">사운드 ON</button>
              <button id="btn-joystick-side-toggle" className="menu-item-btn" type="button">조이스틱: 오른쪽</button>
            </div>
          </div>

          <button id="btn-guide" className="hud-btn guide-btn" type="button" title="이용 가이드 및 조작법">
            ?
          </button>

          {/* 모바일 전용 상단 컴팩트 버튼 (src/mobile/MobileOverlays.tsx 분리 관리) */}
          <MobileTopButtons />
        </div>
      </header>

      {/* 좌측 하단 전체 채팅창 */}
      <aside id="global-chat" className="global-chat">
        <div className="chat-header">
          <span id="chat-title">런던 빌리지 전체 채팅</span>
          <button id="btn-chat-toggle" className="chat-toggle-btn" type="button">접기</button>
        </div>
        <div id="chat-messages" className="chat-messages" />
        <form id="chat-form" className="chat-form">
          <input id="chat-input" type="text" maxLength={80} placeholder="메시지 입력..." autoComplete="off" />
          <button id="chat-send-btn" type="submit">전송</button>
        </form>
      </aside>

      {/* 우측 하단 1:1 DM 채팅창 */}
      <aside id="dm-panel" className="dm-panel hidden">
        <div className="dm-header">
          <div>
            <strong id="dm-partner-name">상대방</strong>
            <div id="dm-partner-meta" className="dm-partner-meta">#00000 · 25세 · ENFP</div>
          </div>
          <div className="dm-head-actions">
            <button id="btn-dm-like" className="dm-head-btn like" type="button" title="주간 인기스타 추천하기">추천</button>
            <button id="btn-dm-add-friend" className="dm-head-btn" type="button" title="친구 추가">친구</button>
            <button id="btn-dm-report" className="dm-head-btn warn" type="button" title="신고하기">신고</button>
            <button id="btn-dm-block" className="dm-head-btn warn" type="button" title="차단하기">차단</button>
            <button id="btn-dm-close" className="dm-head-btn" type="button" title="닫기">✕</button>
          </div>
        </div>
        <div id="dm-messages" className="dm-messages" />
        <form id="dm-form" className="dm-form">
          <input id="dm-input" type="text" maxLength={120} placeholder="1:1 메시지 입력..." autoComplete="off" />
          <button type="submit">전송</button>
        </form>
      </aside>

      {/* 하단 액션 독 (숫자 단축키 표기) */}
      <nav id="action-dock" className="action-dock">
        <button className="dock-btn active" data-action="idle" type="button"><span className="dock-num">1</span> 기본</button>
        <button className="dock-btn" data-action="dance" type="button"><span className="dock-num">2</span> 댄스</button>
        <button className="dock-btn" data-action="handsup" type="button"><span className="dock-num">3</span> 핸즈업</button>
        <button className="dock-btn" data-action="wave" type="button"><span className="dock-num">4</span> 인사</button>
        <button className="dock-btn" data-action="backflip" type="button"><span className="dock-num">5</span> 덤블링</button>
        <button className="dock-btn" data-action="breakdance" type="button"><span className="dock-num">6</span> 브레이크</button>
        <button className="dock-btn" data-action="levitate" type="button"><span className="dock-num">7</span> 공중부양</button>
      </nav>

      {/* 우측 50% 분할 스타일 샵 패널 */}
      <aside id="customizer-panel" className="studio-panel hidden">
        <div className="studio-head">
          <div>
            <h2 id="shop-title">런던 빌리지 스타일 샵</h2>
            <p>왼쪽 캐릭터를 드래그해 360°로 돌려가며 꾸며보세요!</p>
          </div>
          <button id="btn-cust-close" className="studio-head-close-btn" type="button">닫기</button>
        </div>
        <div className="studio-scroll">
          <section className="studio-sec">
            <h3>성별 선택</h3>
            <div id="cust-gender" className="opt-grid" />
          </section>
          <section className="studio-sec">
            <h3>피부 톤</h3>
            <div id="cust-skin-color" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>대표 액션</h3>
            <div id="cust-action" className="opt-grid" />
          </section>
          <section className="studio-sec">
            <h3>헤어 &amp; 모자</h3>
            <div id="cust-hair" className="opt-grid" />
            <div id="cust-hair-color" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>상의 스타일</h3>
            <div id="cust-top" className="opt-grid" />
            <div id="cust-top-color" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>하의 스타일</h3>
            <div id="cust-bottom" className="opt-grid" />
            <div id="cust-bottom-color" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>청키 스니커즈</h3>
            <div id="cust-shoe" className="opt-grid" />
            <div id="cust-shoe-color" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>표정 &amp; 안경/선글라스</h3>
            <div id="cust-face" className="opt-grid" />
          </section>
        </div>
        <div className="studio-foot">
          <button id="btn-cust-save" className="primary-btn" type="button">적용하고 나가기</button>
        </div>
      </aside>

      {/* 우측 50% 분할 VIP 차고 패널 */}
      <aside id="garage-panel" className="studio-panel hidden">
        <div className="studio-head">
          <div>
            <h2>VIP 차고</h2>
            <p>2인승 프리미엄 탈것을 360°로 보고 광장에 내 전용 차량으로 소환해보세요!</p>
          </div>
          <button id="btn-garage-close" className="studio-head-close-btn" type="button">닫기</button>
        </div>
        <div className="studio-scroll">
          <section className="studio-sec">
            <h3>2인승 탈것 선택</h3>
            <div id="garage-vehicles" className="opt-grid" />
          </section>
          <section className="studio-sec">
            <h3>기본 바디 컬러</h3>
            <div id="garage-colors" className="swatch-row" />
          </section>
          <section className="studio-sec">
            <h3>커스텀 랩핑</h3>
            <div id="garage-wraps" className="opt-grid" />
          </section>
        </div>
        <div className="studio-foot">
          <button id="btn-garage-spawn" className="primary-btn" type="button">광장에 소환하고 탑승하기</button>
        </div>
      </aside>

      {/* 1:1 대화목록 모달 (고유코드 검색 + 10개 단위 페이지네이션) */}
      <div id="modal-dm-list" className="modal-backdrop hidden">
        <div className="modal-card dm-list-modal">
          <div className="signup-modal-head">
            <h3>1:1 대화목록</h3>
            <button id="btn-dm-list-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div className="dm-search-bar">
            <input
              id="dm-search-input"
              type="text"
              maxLength={24}
              placeholder="고유코드(#12345) 또는 닉네임 검색..."
              autoComplete="off"
            />
            <button id="btn-dm-search-clear" className="dm-search-clear hidden" type="button" title="검색어 지우기">✕</button>
          </div>
          <div id="dm-list-items" className="list-scroll dm-list-scroll" />
          <div id="dm-pagination" className="dm-pagination hidden">
            <button id="btn-dm-prev" className="page-btn" type="button">이전</button>
            <span id="dm-page-info" className="page-info">1 / 1</span>
            <button id="btn-dm-next" className="page-btn" type="button">다음</button>
          </div>
        </div>
      </div>

      {/* 친구 목록 및 친구 요청함 모달 */}
      <div id="modal-friends" className="modal-backdrop hidden">
        <div className="modal-card friends-modal-card">
          <div className="signup-modal-head">
            <h3>친구 목록 &amp; 요청함</h3>
            <button id="btn-friends-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div className="friends-tabs">
            <button id="tab-friends-list" className="friends-tab active" type="button">내 친구</button>
            <button id="tab-friends-requests" className="friends-tab" type="button">
              친구 요청함
              <span id="friends-req-tab-badge" className="notif-count-badge inline hidden">0</span>
              <span id="friends-req-out-badge" className="notif-count-badge inline outgoing hidden">0</span>
            </button>
          </div>

          <div id="friends-pane-list">
            <div className="friend-add-bar">
              <input id="friend-code-input" type="text" placeholder="고유코드(#12345) 또는 닉네임 입력" />
              <button id="btn-friend-add-code" className="primary-btn small-btn" type="button">요청 보내기</button>
            </div>
            <div id="friends-list-items" className="list-scroll" />
          </div>

          <div id="friends-pane-requests" className="hidden">
            <div className="friend-req-section">
              <div className="friend-req-label">받은 친구 요청 <span id="friend-req-in-count">(0)</span></div>
              <div id="friend-req-in-list" className="list-scroll friend-req-scroll" />
            </div>
            <div className="friend-req-section">
              <div className="friend-req-label">보낸 친구 요청 (수락 대기 중) <span id="friend-req-out-count">(0)</span></div>
              <div id="friend-req-out-list" className="list-scroll friend-req-scroll" />
            </div>
          </div>
        </div>
      </div>

      {/* 실시간 친구 요청 알림 배너 */}
      <div id="friend-req-banner" className="friend-req-banner hidden">
        <div className="friend-req-banner-info">
          <span className="friend-req-banner-tag">친구 요청 알림</span>
          <strong id="friend-req-banner-text">새 친구 요청이 도착했습니다.</strong>
        </div>
        <div className="friend-req-banner-btns">
          <button id="btn-friend-banner-accept" className="slap-banner-btn accept" type="button">수락</button>
          <button id="btn-friend-banner-decline" className="slap-banner-btn decline" type="button">거절</button>
          <button id="btn-friend-banner-inbox" className="slap-banner-btn inbox" type="button">요청함</button>
        </div>
      </div>

      {/* 회원가입 / 프로필 수정 모달 (휴대폰 본인인증 + 선택 대표사진 3장 AI 검수) */}
      <div id="modal-signup" className="modal-backdrop hidden">
        <div className="modal-card signup-modal-card">
          <div className="signup-modal-head">
            <h3 id="signup-title">런던 빌리지 회원가입</h3>
            <button id="btn-signup-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <form id="signup-form" className="signup-form signup-scroll-body">
            {/* 휴대폰 본인인증 (1인 다중 아이디 방지) */}
            <div id="signup-phone-section" className="phone-verify-box">
              <div className="phone-verify-head">
                <span>휴대폰 본인인증 (필수 · 1인 1계정)</span>
                <span id="reg-phone-badge" className="phone-badge pending">미인증</span>
              </div>
              <div id="reg-phone-controls">
                <div className="phone-input-row">
                  <input id="reg-phone" type="tel" maxLength={13} placeholder="010-1234-5678" />
                  <button id="btn-reg-send-otp" className="small-action-btn" type="button">인증번호 발송</button>
                </div>
                <div id="reg-otp-row" className="hidden">
                  <div id="reg-otp-preview" className="otp-preview-pill hidden" />
                  <div className="phone-input-row">
                    <input id="reg-otp" type="text" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리 입력" />
                    <button id="btn-reg-verify-otp" className="small-action-btn confirm" type="button">인증 확인</button>
                  </div>
                </div>
              </div>
              <div id="reg-phone-status" className="verify-status-msg hidden" />
            </div>

            <label>
              닉네임
              <input id="reg-nick" type="text" maxLength={12} required placeholder="예: 포근한여우" />
              <div id="reg-nick-status" className="verify-status-msg hidden" />
            </label>
            <div className="form-row-2">
              <label>
                나이
                <input id="reg-age" type="number" min={19} max={60} defaultValue={25} required />
              </label>
              <label>
                성별
                <select id="reg-gender" defaultValue="남성">
                  <option value="남성">남성</option>
                  <option value="여성">여성</option>
                </select>
              </label>
            </div>
            <label>
              MBTI
              <select id="reg-mbti" defaultValue="ENFP">
                <option value="ENFP">ENFP</option>
                <option value="ENFJ">ENFJ</option>
                <option value="ENTP">ENTP</option>
                <option value="ENTJ">ENTJ</option>
                <option value="INFP">INFP</option>
                <option value="INFJ">INFJ</option>
                <option value="INTP">INTP</option>
                <option value="INTJ">INTJ</option>
                <option value="ESFP">ESFP</option>
                <option value="ESFJ">ESFJ</option>
                <option value="ESTP">ESTP</option>
                <option value="ESTJ">ESTJ</option>
                <option value="ISFP">ISFP</option>
                <option value="ISFJ">ISFJ</option>
                <option value="ISTP">ISTP</option>
                <option value="ISTJ">ISTJ</option>
              </select>
            </label>
            <label>
              이상형 / 대화 스타일
              <input id="reg-ideal" type="text" maxLength={40} placeholder="예: 잘 웃고 음악 취향 비슷한 분" />
            </label>
            <label>
              관심사
              <input id="reg-interest" type="text" maxLength={40} placeholder="예: 산책 · 카페투어 · 드라이브" />
            </label>
            <label>
              거주 지역 / 주소 (선택)
              <input id="reg-address" type="text" maxLength={30} placeholder="예: 서울시 강남구" />
            </label>
            <label>
              나를 한마디로 소개한다면? (선택)
              <input id="reg-oneliner" type="text" maxLength={50} placeholder="예: 밤산책과 좋은 음악을 좋아하는 편이에요" />
            </label>

            {/* 대표 프로필 사진 3장 (선택사항 · AI 선정성 검수) */}
            <div id="signup-photos-section" className="photo-upload-box">
              <div className="photo-upload-head">
                <span>대표 프로필 사진 (선택 · 최대 3장)</span>
              </div>
              <p className="photo-upload-tip">
                비키니·수영복 등 중요 부위가 가려진 사진은 허용되며, 과도한 노출·선정적 이미지는 AI가 자동 차단합니다.
              </p>
              <input id="reg-photo-file" type="file" accept="image/*" className="hidden" />
              <div id="reg-photo-grid" className="photo-upload-grid" />
              <div id="reg-photo-status" className="verify-status-msg hidden" />
            </div>

            <div className="modal-actions">
              <button id="btn-signup-submit" className="primary-btn" type="submit">회원가입 완료하기</button>
              <button id="btn-logout" className="danger-btn hidden" type="button">로그아웃</button>
            </div>
          </form>
        </div>
      </div>

      {/* 기존 회원 로그인 모달 (비회원 접속 중 로그인 전환용) */}
      <div id="modal-login" className="modal-backdrop hidden">
        <div className="modal-card">
          <div className="signup-modal-head">
            <h3>회원 로그인</h3>
            <button id="btn-modal-login-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <p className="modal-sub">Google 클라우드 계정 또는 가입하신 휴대폰 번호로 바로 회원 전환하세요.</p>
          <button id="btn-modal-google-login" className="google-auth-btn modal-google-btn" type="button">
            <svg className="google-auth-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96z" />
            </svg>
            <span>Google 계정으로 바로 로그인</span>
          </button>
          <div className="modal-or-divider"><span>또는 휴대폰 번호 로그인</span></div>
          <div className="phone-verify-box">
            <div className="phone-input-row">
              <input id="modal-login-phone" type="tel" maxLength={13} placeholder="가입한 휴대폰 번호 (010-1234-5678)" />
              <button id="btn-modal-login-send" className="small-action-btn" type="button">인증번호</button>
            </div>
            <div id="modal-login-otp-area" className="hidden">
              <div id="modal-login-otp-preview" className="otp-preview-pill hidden" />
              <div className="phone-input-row">
                <input id="modal-login-otp" type="text" inputMode="numeric" maxLength={6} placeholder="인증번호 6자리 입력" />
                <button id="btn-modal-login-verify" className="small-action-btn confirm" type="button">로그인</button>
              </div>
            </div>
            <div id="modal-login-status" className="verify-status-msg hidden" />
          </div>
          <div className="modal-actions">
            <button id="btn-modal-login-to-signup" className="primary-btn" type="button">신규 회원가입</button>
          </div>
        </div>
      </div>

      {/* 차단 관리 모달 */}
      <div id="modal-blocklist" className="modal-backdrop hidden">
        <div className="modal-card">
          <div className="signup-modal-head">
            <h3>차단된 사용자 관리</h3>
            <button id="btn-blocklist-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div id="blocklist-items" className="list-scroll" />
        </div>
      </div>

      {/* 신고 모달 */}
      <div id="modal-report" className="modal-backdrop hidden">
        <div className="modal-card">
          <div className="signup-modal-head">
            <h3 id="report-target-name">사용자 신고</h3>
            <button id="btn-report-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <label className="field-block">
            신고 사유
            <select id="report-reason" defaultValue="욕설 / 비하 표현">
              <option value="욕설 / 비하 표현">욕설 / 비하 표현</option>
              <option value="부적절한 만남 유도">부적절한 만남 유도</option>
              <option value="도배 / 스팸">도배 / 스팸</option>
              <option value="기타 불쾌한 행위">기타 불쾌한 행위</option>
            </select>
          </label>
          <label className="field-block">
            상세 내용
            <textarea id="report-detail" rows={3} placeholder="신고 내용을 간단히 적어주세요." />
          </label>
          <div className="modal-actions">
            <button id="btn-report-submit" className="danger-btn" type="button">신고 및 차단</button>
          </div>
        </div>
      </div>

      {/* 상대방 상세 프로필 모달 */}
      <div id="modal-profile" className="modal-backdrop hidden">
        <div className="modal-card profile-card">
          <div className="signup-modal-head">
            <div className="prof-head">
              <h3 id="prof-name">닉네임</h3>
              <span id="prof-uid" className="prof-uid">#00000</span>
            </div>
            <button id="btn-profile-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div id="prof-meta" className="prof-meta">25세 · 여성 · ENFP</div>
          <div id="prof-oneliner-box" className="prof-oneliner-box hidden">
            <span className="prof-oneliner-label">나를 한마디로</span>
            <p id="prof-oneliner" />
          </div>
          <div id="prof-photos" className="prof-photos hidden" />
          <div className="prof-box">
            <div id="prof-address-row" className="hidden"><span>거주 지역</span><strong id="prof-address">-</strong></div>
            <div><span>이상형</span><strong id="prof-ideal">-</strong></div>
            <div><span>관심사</span><strong id="prof-interest">-</strong></div>
          </div>
          <div className="modal-actions wrap-actions">
            <button id="btn-profile-dm" className="primary-btn" type="button">1:1 대화 신청</button>
            <button id="btn-profile-friend" className="secondary-btn" type="button">친구 추가</button>
            <button id="btn-profile-report" className="danger-btn" type="button">신고</button>
            <button id="btn-profile-block" className="danger-btn" type="button">차단</button>
          </div>
        </div>
      </div>

      {/* 프로필 사진 확대 보기 라이트박스 */}
      <div id="modal-photo-lightbox" className="modal-backdrop hidden">
        <div className="modal-card lightbox-card">
          <button id="btn-lightbox-close" className="modal-corner-close" type="button" aria-label="닫기" title="닫기">✕</button>
          <img id="lightbox-img" className="photo-lightbox-img" alt="프로필 대표 사진" />
        </div>
      </div>

      {/* VIP 테이블 샴페인 주문 모달 */}
      <div id="modal-table-vip" className="modal-backdrop hidden">
        <div className="modal-card wide-modal">
          <div className="signup-modal-head">
            <h3 id="vip-table-title">VIP 테이블 주문</h3>
            <button id="btn-table-vip-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <p className="modal-sub">원하는 샴페인 패키지를 선택하면 60초 VIP 샴페인걸 쇼와 대형 LED 전광판 글쓰기 횟수가 옵션별로 지급됩니다!</p>
          <div id="vip-option-list" className="vip-opt-list" />
        </div>
      </div>

      {/* 통합 코인 결제 모달 */}
      <div id="modal-checkout" className="modal-backdrop hidden">
        <div className="modal-card">
          <div className="signup-modal-head">
            <h3>코인 결제 확인</h3>
            <button id="btn-checkout-cancel" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <div id="checkout-items" className="checkout-items" />
          <div id="checkout-voucher-box" className="checkout-voucher-box hidden">
            <div className="checkout-voucher-info">
              <strong id="checkout-voucher-title">유료 상품 무료 교환권 보유</strong>
              <span id="checkout-voucher-desc">1장 사용 시 유료 상품 1개를 0 C로 무료 획득할 수 있어요!</span>
            </div>
            <button id="btn-checkout-voucher-toggle" className="checkout-voucher-btn" type="button">
              무료 교환권 적용
            </button>
          </div>
          <div className="checkout-coin-summary">
            <div className="checkout-total-row">
              <span>최종 필요 코인</span>
              <strong id="checkout-total">0 C</strong>
            </div>
            <div className="checkout-balance-row">
              <span>내 보유 코인</span>
              <strong id="checkout-balance">0 C</strong>
            </div>
            <div className="checkout-balance-row after">
              <span>결제 후 잔액</span>
              <strong id="checkout-after">0 C</strong>
            </div>
          </div>
          <div id="checkout-shortfall" className="verify-status-msg err hidden" />
          <div className="modal-actions">
            <button id="btn-checkout-pay" className="primary-btn" type="button">코인으로 결제하기</button>
            <button id="btn-checkout-recharge" className="primary-btn coin-charge-btn hidden" type="button">코인 지갑 보기 (유료 충전 추후 오픈)</button>
          </div>
        </div>
      </div>

      {/* 코인 지갑 모달 (회원 전용 · 유료 충전 추후 오픈 예정) */}
      <div id="modal-coin-shop" className="modal-backdrop hidden">
        <div className="modal-card wide-modal coin-shop-modal">
          <button
            id="btn-coin-shop-close"
            className="modal-corner-close"
            type="button"
            aria-label="코인 지갑 닫기"
            title="닫기"
          >
            ✕
          </button>
          <div className="coin-shop-header">
            <div>
              <h3 id="coin-shop-title">런던 빌리지 코인 지갑</h3>
              <p className="modal-sub">접속 적립(1초 +1 C), 낚시·미니게임·주간 랭킹 보상으로 코인을 무료로 모을 수 있습니다.</p>
            </div>
            <div className="coin-shop-balance-box">
              <span className="coin-bal-label">내 보유 코인</span>
              <strong id="coin-shop-balance">0 C</strong>
              <span id="coin-shop-vouchers" className="coin-shop-voucher-pill hidden">무료 상품권 0장</span>
            </div>
          </div>

          <div className="coin-shop-body">
            <div className="coin-earn-card">
              <div className="coin-earn-top">
                <span>실시간 접속 적립 (1초 = +1 C)</span>
                <span id="coin-earn-status" className="coin-earn-badge active">적립 중</span>
              </div>
              <div className="coin-daily-bar-wrap">
                <div id="coin-daily-fill" className="coin-daily-fill" style={{ width: '0%' }} />
              </div>
              <div className="coin-earn-meta">
                <span id="coin-daily-text">오늘 적립: 0 / 15,000 C</span>
                <span>백그라운드 3분 정지 · 30분 잠수 자동 퇴장</span>
              </div>
            </div>

            <div className="coin-section-title">유료 코인 충전 패키지 · 추후 오픈 예정</div>
            <div className="coin-coming-soon-banner">
              <strong>유료 코인 충전 기능은 추후 오픈 예정입니다.</strong>
              <span>현재는 현금 결제 없이 접속 적립과 미니게임(낚시·팔씨름·뺨 때리기·주간 랭킹)으로 코인을 모아 모든 콘텐츠를 즐길 수 있습니다.</span>
            </div>
            <div id="coin-pack-grid" className="coin-pack-grid" />

            <div className="coin-section-title">최근 코인 적립·사용 내역</div>
            <div id="coin-history-list" className="coin-history-list" />
          </div>
        </div>
      </div>

      {/* VIP 전광판 메시지 모달 */}
      <div id="modal-shoutout" className="modal-backdrop hidden">
        <div className="modal-card">
          <div className="signup-modal-head">
            <h3>클럽 대형 LED 전광판</h3>
            <button id="btn-shoutout-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <p className="modal-sub">VIP 테이블 구매자 본인만 클럽 대형 LED 스크린에 메시지를 띄울 수 있습니다!</p>
          <div id="shoutout-quota-badge" className="shoutout-quota-badge">남은 송출 횟수: 0 / 0회 · VIP 구매자 전용</div>
          <input id="shoutout-input" className="full-input" type="text" maxLength={36} placeholder="예: 오늘 밤 다 같이 즐겨요!" />
          <div className="modal-actions">
            <button id="btn-shoutout-send" className="primary-btn" type="button">전광판 송출</button>
          </div>
        </div>
      </div>

      {/* 이용 가이드 (?) 모달 */}
      <div id="modal-guide" className="modal-backdrop hidden">
        <div className="modal-card guide-modal">
          <div className="signup-modal-head">
            <h3 id="guide-title">런던 빌리지 이용 가이드</h3>
            <button id="btn-guide-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <p id="guide-sub" className="modal-sub">실시간 현지 시간대로 변화하는 광장과 클럽에서 최대 100명의 유저와 함께 소통해보세요!</p>
          <div className="guide-scroll">
            <section className="guide-sec">
              <h4>코인 시스템 &amp; 잠수 방지 안내</h4>
              <ul className="guide-list">
                <li><b>첫 회원가입 보너스</b>: 휴대폰 본인인증 완료 시 <b>5,000 C</b> 즉시 지급</li>
                <li><b>실시간 접속 적립</b>: 회원 접속 중 <b>1초당 +1 C</b> 적립 (일일 상한 <b>15,000 C</b>)</li>
                <li><b>1:1 대화</b>: 신규 상대와 첫 대화 성사 시 신청자 <b>500 C</b> 최초 1회 차감 (이후 영구 무료)</li>
                <li><b>부정 적립 방지</b>: 백그라운드 탭 3분 이상 시 적립 일시정지 · <b>30분 무응답 시 자동 퇴장</b></li>
                <li><b>비회원 제한</b>: 비회원은 코인 적립·충전 및 유료 기능 결제가 불가능합니다</li>
              </ul>
            </section>
            <section className="guide-sec guide-pc-only">
              <h4>이동 &amp; 카메라 조작 (PC)</h4>
              <ul className="guide-list">
                <li><span className="guide-kbd">WASD</span> / <span className="guide-kbd">방향키</span> 또는 <b>바닥 클릭</b>으로 이동</li>
                <li><span className="guide-kbd">Space</span> 점프 · <b>마우스 드래그 / 휠·트랙패드</b>로 시점 회전 및 확대·축소</li>
                <li><span className="guide-kbd">V</span> 1인칭 / 3인칭 시점 전환</li>
                <li><span className="guide-kbd">1</span>~<span className="guide-kbd">7</span> 기본 · 댄스 · 핸즈업 · 인사 · 덤블링 · 브레이크 · 공중부양</li>
              </ul>
            </section>
            <section className="guide-sec guide-pc-only">
              <h4>상호작용 &amp; 차량 · VIP 테이블 단축키 (PC)</h4>
              <ul className="guide-list">
                <li><span className="guide-kbd">E</span> 건물 입장/퇴장 · 벤치 착석 · <b>내 차량 / 허락받은 차량</b> 탑승·하차 · VIP 테이블 주문/착석</li>
                <li><span className="guide-kbd">G</span> <b>타인 차량 / VIP 테이블 근처</b>에서 합석·탑승 요청 / <b>주인</b>은 요청 승낙</li>
                <li><span className="guide-kbd">R</span> 가까이 있는 사람 프로필 보기 (캐릭터를 직접 클릭해도 열람 가능)</li>
                <li><span className="guide-kbd">B</span> 클럽 VIP 테이블 구매자 전용 <b>대형 LED 전광판 글쓰기</b> (옵션별 횟수 제공)</li>
                <li><span className="guide-kbd">Q</span> 내 VIP 테이블에서 추가 샴페인 패키지 주문</li>
              </ul>
            </section>
            <section className="guide-sec guide-mobile-only">
              <h4>모바일 터치 &amp; 조이스틱 조작 안내</h4>
              <ul className="guide-list">
                <li><b>이동 조이스틱</b>: 하단 원형 스틱을 손가락으로 끌어 자유롭게 이동·운전 (메뉴 &gt; 화면·조작 설정에서 왼손/오른손 전환 가능)</li>
                <li><b>시야 회전 &amp; 확대/축소</b>: 화면 빈 곳을 한 손가락으로 드래그해 상하좌우 시야 회전, 두 손가락으로 확대·축소</li>
                <li><b>상호작용 · 프로필</b>: 건물, 차량, 테이블, 사람 가까이 가면 하단에 뜨는 안내 버튼을 터치 (상대 캐릭터를 직접 터치해도 프로필 열람)</li>
                <li><b>전체 기능 메뉴</b>: 우측 상단 <b>메뉴</b> 버튼에서 계정·스타일 샵·VIP 차고·액션(1~7)·친구·빌리지 이동·설정을 모두 이용할 수 있습니다</li>
                <li><b>미니게임(낚시 · 팔씨름 · 뺨 때리기)</b>: 경기 중 하단 큰 버튼을 빠르게 터치해 플레이합니다</li>
              </ul>
            </section>
            <section className="guide-sec">
              <h4>빌리지 주요 시설 (런던 · 서울 · 도쿄 · 체르마트 공통)</h4>
              <ul className="guide-list">
                <li><b>VIP 차고</b>: 2인승 프리미엄 탈것 360° 쇼룸 &amp; 소환 (59,000 ~ 149,000 C)</li>
                <li><b>스타일 샵</b>: 360° 피팅 스튜디오 (유료 코디 19,000 ~ 49,000 C)</li>
                <li><b>주간 랭킹 게시판</b>: 뺨 때리기 · 최장 활동왕 · 인기스타 TOP 10 주간 코인 보상</li>
                <li><b>CLUB PULSE</b>: 1F/2F 아일랜드 EDM 라이브 라운지 · 대중형 VIP 테이블 (100,000 C~)</li>
                <li><b>CLUB NOIR</b>: 360° 중앙 디제이 부스 &amp; 대형 LED 전광판 별빛 라운지</li>
                <li><b>SLAP ARENA &amp; ARM ARENA</b>: 뺨 때리기 &amp; 팔씨름 챔피언십 경기장 (PvP · 친구 초대 · NPC 대전)</li>
                <li><b>호수 낚시터 &amp; 물고기 교환소</b>: 남서쪽 호수 부두에서 SPACE 연타로 18종 물고기 낚시 (24시간 최대 10마리 포획 · 코인 교환)</li>
              </ul>
            </section>
          </div>
        </div>
      </div>

      {/* 주간 랭킹 게시판 (3열 대형 보드) 모달 */}
      <div id="modal-ranking" className="modal-backdrop hidden">
        <div className="modal-card ranking-modal">
          <button id="btn-ranking-close-x" className="modal-corner-close" type="button" aria-label="닫기">✕</button>
          <div className="ranking-head">
            <div>
              <h3 id="ranking-title">전체 빌리지 주간 랭킹 보드</h3>
              <p className="modal-sub">모든 빌리지(런던 · 서울 · 도쿄 · 체르마트) 유저 통합 집계 · 매주 월요일 00:00 (KST) 자동 정산되며 부문별 TOP 10 회원에게 코인 보상이 지급됩니다.</p>
            </div>
            <div className="ranking-timer-box">
              <span className="ranking-timer-label">이번 주 정산까지 남은 시간</span>
              <strong id="ranking-countdown">--일 --:--:--</strong>
            </div>
          </div>

          <div className="ranking-reward-strip">
            <span><b>1위</b> 30,000 C + WEEKLY KING 칭호</span>
            <span><b>2위</b> 18,000 C</span>
            <span><b>3위</b> 12,000 C</span>
            <span><b>4~10위</b> 5,000 C</span>
          </div>

          <div className="ranking-grid-3">
            <section className="ranking-col col-slap">
              <div className="ranking-col-head">
                <h4>주간 뺨 때리기 챔피언</h4>
                <span>승수 · 최고 타격 점수</span>
              </div>
              <div id="ranking-list-slap" className="ranking-list" />
              <div id="ranking-my-slap" className="ranking-my-bar">내 기록: 로그인 필요</div>
            </section>

            <section className="ranking-col col-activity">
              <div className="ranking-col-head">
                <h4>주간 최장 활동왕</h4>
                <span>유효 접속 활동 시간 (잠수 제외)</span>
              </div>
              <div id="ranking-list-activity" className="ranking-list" />
              <div id="ranking-my-activity" className="ranking-my-bar">내 기록: 로그인 필요</div>
            </section>

            <section className="ranking-col col-pop">
              <div className="ranking-col-head">
                <h4>주간 인기스타</h4>
                <span>1:1 대화 추천 누적 수</span>
              </div>
              <div id="ranking-list-pop" className="ranking-list" />
              <div id="ranking-my-pop" className="ranking-my-bar">내 기록: 로그인 필요</div>
            </section>
          </div>
        </div>
      </div>

      {/* 뺨 때리기 경기장 참가 모달 */}
      <div id="modal-slap-lobby" className="modal-backdrop hidden">
        <div className="modal-card slap-lobby-modal">
          <button id="btn-slap-lobby-close" className="modal-corner-close" type="button" aria-label="닫기">✕</button>
          <h3>SLAP ARENA · 뺨 때리기 챔피언십</h3>
          <p className="modal-sub">
            참가 티켓 제한 없이 누구나 무제한 무료로 참가하고, 승리 시 시스템 코인 보상을 획득하세요.
          </p>

          <div className="slap-lobby-info">
            <div className="slap-info-row">
              <span>경기 참가 티켓</span>
              <strong id="slap-ticket-status">무제한 무료 참가</strong>
            </div>
            <div className="slap-info-row">
              <span>친구 초대 대전 (24시간 제한)</span>
              <strong id="slap-friend-limit-status">0 / 10회 사용</strong>
            </div>
            <div className="slap-info-row">
              <span>승리 보상 (일일 최대 10회)</span>
              <strong>PvP +600 C · 챔피언 NPC +300 C</strong>
            </div>
            <div className="slap-info-row">
              <span>현재 실제 유저 매칭 대기</span>
              <strong id="slap-queue-status">0명 대기 중</strong>
            </div>
          </div>

          <div className="slap-rule-note">
            공격 턴마다 좌우로 움직이는 게이지를 <b>SPACE 키</b>(또는 타격 버튼)로 정중앙 골드 존에 맞출수록 강력한 타격이 들어갑니다.
            3라운드 선공·후공 교대 또는 상대 HP 0 달성 시 KO 승리!
          </div>

          <div className="slap-lobby-actions">
            <button id="btn-slap-queue-pvp" className="primary-btn slap-pvp-btn" type="button">
              실제 유저 대전 매칭 신청 (승리 +600 C)
            </button>
            <button id="btn-slap-start-npc" className="secondary-btn slap-npc-btn" type="button">
              챔피언 NPC 바로 대전 시작 (승리 +300 C)
            </button>
          </div>

          <div className="slap-invite-section">
            <div className="slap-invite-head">
              <h4>친구 · 접속 유저 초대 대전</h4>
              <button id="btn-slap-invite-refresh" className="slap-mini-btn" type="button">새로고침</button>
            </div>
            <div id="slap-invite-pending" className="slap-invite-pending hidden">
              <span id="slap-invite-pending-text">초대 수락 대기 중...</span>
              <button id="btn-slap-invite-cancel" className="slap-mini-btn danger" type="button">초대 취소</button>
            </div>
            <div id="slap-invite-list" className="slap-invite-list" />
          </div>
        </div>
      </div>

      {/* 슬랩 아레나 친구 대전 초대 수신 배너 */}
      <div id="slap-invite-banner" className="slap-invite-banner hidden">
        <div className="slap-invite-banner-info">
          <span className="slap-invite-tag">SLAP ARENA 초대</span>
          <strong id="slap-invite-banner-text">친구가 1:1 뺨 때리기 대전에 초대했습니다.</strong>
        </div>
        <div className="slap-invite-banner-btns">
          <button id="btn-slap-invite-accept" className="slap-banner-btn accept" type="button">수락 후 바로 이동</button>
          <button id="btn-slap-invite-decline" className="slap-banner-btn decline" type="button">거절</button>
        </div>
      </div>

      {/* 뺨 때리기 실시간 중계 및 게이지 HUD (중앙 3D 시야 방해 없음) */}
      <div id="slap-match-hud" className="slap-match-hud hidden">
        <div className="slap-scoreboard">
          <div className="slap-fighter-card left">
            <div className="slap-fighter-top">
              <strong id="slap-left-name">BLUE CORNER</strong>
              <span id="slap-left-hp-text">100 / 100</span>
            </div>
            <div className="slap-hp-track">
              <div id="slap-left-hp-fill" className="slap-hp-fill left" style={{ width: '100%' }} />
            </div>
          </div>

          <div className="slap-center-badge">
            <div id="slap-round-label" className="slap-round-label">ROUND 1 / 3</div>
            <div id="slap-turn-status" className="slap-turn-status">경기 준비 중</div>
            <button id="btn-slap-exit-match" className="slap-exit-btn" type="button">경기 종료</button>
          </div>

          <div className="slap-fighter-card right">
            <div className="slap-fighter-top">
              <span id="slap-right-hp-text">100 / 100</span>
              <strong id="slap-right-name">RED CORNER</strong>
            </div>
            <div className="slap-hp-track">
              <div id="slap-right-hp-fill" className="slap-hp-fill right" style={{ width: '100%' }} />
            </div>
          </div>
        </div>

        <div className="slap-callout-stack">
          <div id="slap-impact-callout" className="slap-impact-callout hidden" />
          <div id="slap-crowd-cheer" className="slap-crowd-cheer hidden" />
        </div>

        <div id="slap-gauge-box" className="slap-gauge-box hidden">
          <div className="slap-gauge-header">
            <span>내 공격 턴 · 중앙 골드 존에 맞춰 SPACE 키를 누르세요</span>
            <strong id="slap-gauge-hint">정밀할수록 타격력 극대화</strong>
          </div>
          <div className="slap-gauge-track">
            <div className="slap-zone-good" />
            <div className="slap-zone-crit" />
            <div className="slap-zone-perfect" />
            <div id="slap-gauge-needle" className="slap-gauge-needle" />
          </div>
          <button id="btn-slap-strike" className="slap-strike-btn" type="button">
            타격하기 (SPACE)
          </button>
        </div>
      </div>
      {/* 호수 낚시 실시간 HUD (중앙 3D 호수·찌 시야 방해 없음) */}
      <div id="fishing-hud" className="fishing-hud hidden">
        <div className="fishing-top-bar">
          <div className="fishing-top-meta">
            <strong>호수 낚시터</strong>
            <span className="fishing-sep" aria-hidden="true">·</span>
            <span id="fish-quota-text" className="tabular-nums">24시간 포획 0 / 10마리</span>
            <span className="fishing-sep" aria-hidden="true">·</span>
            <span id="fish-basket-count-hud" className="tabular-nums">어망 0마리</span>
          </div>
          <div className="fishing-top-actions">
            <button id="btn-fish-open-exchange" className="fishing-mini-btn exchange" type="button">어망 · 시세표</button>
            <button id="btn-fish-exit" className="fishing-mini-btn exit" type="button">낚시 종료 (ESC)</button>
          </div>
        </div>

        <div id="fishing-callout" className="fishing-callout hidden" />

        <div className="fishing-bottom-dock">
          <div id="fishing-battle-box" className="fishing-battle-box hidden">
            <div className="fishing-battle-head">
              <span id="fish-battle-label">입질! SPACE 키를 빠르게 연타하세요!</span>
              <span id="fish-battle-timer" className="tabular-nums">10.0초</span>
            </div>
            <div className="fishing-progress-track">
              <div id="fish-progress-fill" className="fishing-progress-fill" style={{ width: '30%' }} />
            </div>
            <div id="fish-battle-tip" className="fishing-battle-tip">
              난이도가 높을수록 물고기의 저항이 강해집니다.
            </div>
          </div>

          <div className="fishing-action-row">
            <button id="btn-fish-action" className="fishing-action-btn" type="button">
              낚싯대 던지기 (SPACE)
            </button>
          </div>
          <div id="fishing-sub-hint" className="fishing-sub-hint">
            SPACE 키 또는 버튼을 눌러 찌를 던지고, 입질 신호가 오면 연타해서 물고기를 끌어올리세요!
          </div>
        </div>
      </div>

      {/* 물고기 교환소 & 도감 모달 */}
      <div id="modal-fish-exchange" className="modal-backdrop hidden">
        <div className="modal-card wide-modal fish-exchange-modal">
          <div className="signup-modal-head">
            <h3>물고기 교환소</h3>
            <button id="btn-fish-exchange-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>

          <div className="fish-summary-strip">
            <div className="fish-summary-item">
              <span>24시간 포획</span>
              <strong id="fish-ex-quota" className="tabular-nums">0 / 10마리</strong>
            </div>
            <div className="fish-summary-item">
              <span>보유 어망</span>
              <strong id="fish-ex-basket-count" className="tabular-nums">0마리</strong>
            </div>
            <div className="fish-summary-item">
              <span>일괄 교환 예상</span>
              <strong id="fish-ex-total-coins" className="tabular-nums">0 C</strong>
            </div>
          </div>
          <div id="fish-ex-reset-note" className="fish-reset-note hidden" />

          <div className="friends-tabs fish-tabs">
            <button id="tab-fish-basket" className="friends-tab active" type="button">내 어망 (코인 교환)</button>
            <button id="tab-fish-dex" className="friends-tab" type="button">물고기 도감 &amp; 시세표 (18종)</button>
          </div>

          <div id="fish-pane-basket" className="fish-pane">
            <div id="fish-basket-list" className="fish-list-scroll" />
            <div className="fish-sell-footer">
              <button id="btn-fish-sell-all" className="primary-btn fish-sell-all-btn" type="button">
                전체 물고기 코인 교환 (+0 C)
              </button>
            </div>
          </div>

          <div id="fish-pane-dex" className="fish-pane hidden">
            <div id="fish-dex-summary" className="fish-dex-summary">발견한 어종: 0 / 18종</div>
            <div id="fish-dex-list" className="fish-list-scroll" />
          </div>
        </div>
      </div>

      {/* 팔씨름 챔피언십 참가 모달 (PvP · 친구 초대 · 3단계 NPC AI) */}
      <div id="modal-arm-lobby" className="modal-backdrop hidden">
        <div className="modal-card slap-lobby-modal arm-lobby-modal">
          <button id="btn-arm-lobby-close" className="modal-corner-close" type="button" aria-label="닫기">✕</button>
          <h3>ARM ARENA · 팔씨름 챔피언십</h3>
          <p className="modal-sub">
            누구나 무제한 무료로 참가할 수 있습니다. SPACE 키를 빠르게 연타해 상대 팔을 넘기고, SHIFT 파워 버스트로 승부를 뒤집으세요!
          </p>

          <div className="slap-lobby-info">
            <div className="slap-info-row">
              <span>경기 참가</span>
              <strong>무제한 무료 참가</strong>
            </div>
            <div className="slap-info-row">
              <span>친구 초대 대전 (24시간 제한)</span>
              <strong id="arm-friend-limit-status">0 / 10회 사용</strong>
            </div>
            <div className="slap-info-row">
              <span>승리 코인 보상 (일일 최대 10회)</span>
              <strong>PvP +600 C · NPC 최대 +420 C</strong>
            </div>
            <div className="slap-info-row">
              <span>현재 실제 유저 매칭 대기</span>
              <strong id="arm-queue-status">0명 대기 중</strong>
            </div>
          </div>

          <div className="slap-rule-note arm-rule-note">
            <b>SPACE 키 연타</b>로 상대를 밀어내고, 연타할수록 차오르는 <b>파워 버스트(100%)</b>가 가득 차면 <b>SHIFT 키</b>(또는 버스트 버튼)로 강력한 한 방을 날릴 수 있습니다!
          </div>

          <div className="slap-lobby-actions">
            <button id="btn-arm-queue-pvp" className="primary-btn arm-pvp-btn" type="button">
              실제 유저 팔씨름 매칭 신청 (승리 +600 C)
            </button>
          </div>

          <div className="arm-npc-tier-section">
            <div className="arm-npc-head">NPC 바로 대전 (난이도 선택)</div>
            <div className="arm-npc-grid">
              <button id="btn-arm-npc-rookie" className="arm-npc-btn rookie" type="button">
                <strong>초급 AI · 민수</strong>
                <span>승리 +180 C</span>
              </button>
              <button id="btn-arm-npc-pro" className="arm-npc-btn pro" type="button">
                <strong>중급 AI · 태훈</strong>
                <span>승리 +280 C</span>
              </button>
              <button id="btn-arm-npc-champion" className="arm-npc-btn champion" type="button">
                <strong>챔피언 AI · 브루노</strong>
                <span>승리 +420 C</span>
              </button>
            </div>
          </div>

          <div className="slap-invite-section">
            <div className="slap-invite-head">
              <h4>친구 · 접속 유저 1:1 팔씨름 초대</h4>
              <button id="btn-arm-invite-refresh" className="slap-mini-btn" type="button">새로고침</button>
            </div>
            <div id="arm-invite-pending" className="slap-invite-pending hidden">
              <span id="arm-invite-pending-text">초대 수락 대기 중...</span>
              <button id="btn-arm-invite-cancel" className="slap-mini-btn danger" type="button">초대 취소</button>
            </div>
            <div id="arm-invite-list" className="slap-invite-list" />
          </div>
        </div>
      </div>

      {/* 팔씨름장 친구 대전 초대 수신 배너 */}
      <div id="arm-invite-banner" className="slap-invite-banner arm-invite-banner hidden">
        <div className="slap-invite-banner-info">
          <span className="slap-invite-tag arm-invite-tag">ARM ARENA 팔씨름 초대</span>
          <strong id="arm-invite-banner-text">친구가 1:1 팔씨름 대전에 초대했습니다.</strong>
        </div>
        <div className="slap-invite-banner-btns">
          <button id="btn-arm-invite-accept" className="slap-banner-btn accept" type="button">수락 후 바로 이동</button>
          <button id="btn-arm-invite-decline" className="slap-banner-btn decline" type="button">거절</button>
        </div>
      </div>

      {/* 팔씨름 실시간 중계 및 힘겨루기 HUD (중앙 3D 시야 완전 확보) */}
      <div id="arm-match-hud" className="arm-match-hud hidden">
        <div className="arm-hud-top-stack">
          <div className="arm-top-board">
            <div className="arm-fighter-pill left">
              <strong id="arm-left-name">BLUE CORNER</strong>
              <span id="arm-left-fever-txt" className="tabular-nums">버스트 0%</span>
            </div>
            <div className="arm-center-meta">
              <div id="arm-timer-label" className="arm-timer-label tabular-nums">35.0초</div>
              <div id="arm-status-label" className="arm-status-label">경기 준비 중</div>
              <button id="btn-arm-exit-match" className="slap-exit-btn" type="button">경기 종료</button>
            </div>
            <div className="arm-fighter-pill right">
              <strong id="arm-right-name">RED CORNER</strong>
              <span id="arm-right-fever-txt" className="tabular-nums">버스트 0%</span>
            </div>
          </div>

          {/* 힘겨루기 균형 바 (상단 스코어보드 바로 아래 밀착 배치) */}
          <div className="arm-balance-wrap">
            <div className="arm-balance-labels">
              <span>LEFT PIN</span>
              <span id="arm-balance-pct" className="tabular-nums">팽팽한 접전!</span>
              <span>RIGHT PIN</span>
            </div>
            <div className="arm-balance-track">
              <div className="arm-balance-mid" />
              <div id="arm-balance-fill-left" className="arm-balance-fill left" style={{ width: '50%' }} />
              <div id="arm-balance-marker" className="arm-balance-marker" style={{ left: '50%' }} />
            </div>
          </div>
        </div>

        <div id="arm-callout" className="arm-callout hidden" />

        <div id="arm-controls-dock" className="arm-controls-dock hidden">
          <div className="arm-fever-bar-wrap">
            <div className="arm-fever-head">
              <span>파워 버스트 게이지</span>
              <strong id="arm-my-fever-pct" className="tabular-nums">0%</strong>
            </div>
            <div className="arm-fever-track">
              <div id="arm-my-fever-fill" className="arm-fever-fill" style={{ width: '0%' }} />
            </div>
          </div>
          <div className="arm-btn-row">
            <button id="btn-arm-tap" className="arm-tap-btn" type="button">
              힘주기! (SPACE 연타)
            </button>
            <button id="btn-arm-burst" className="arm-burst-btn" type="button" disabled>
              파워 버스트! (SHIFT)
            </button>
          </div>
        </div>
      </div>

      {/* 도시 빌리지 이동 모달 */}
      <div id="modal-villages" className="modal-backdrop hidden">
        <div className="modal-card village-modal-card">
          <div className="signup-modal-head">
            <h3>빌리지 이동</h3>
            <button id="btn-villages-close" className="modal-top-close-btn" type="button">닫기</button>
          </div>
          <p className="modal-sub">
            원하는 도시 빌리지로 즉시 이동할 수 있어요. 보유 코인, 스타일, 차량, 친구 목록은 모든 빌리지에서 그대로 유지됩니다.
          </p>
          <div id="village-list" className="village-list" />
        </div>
      </div>

      {/* 모바일 전용 계층형 메뉴 및 원형 조이스틱 (src/mobile/MobileOverlays.tsx 분리 관리) */}
      <MobileOverlays />
    </div>
  );
}
