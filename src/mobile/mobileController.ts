// =========================================================
// MOBILE CONTROLLER MODULE (ISOLATED FROM PC LOGIC)
// Handles:
// - Mobile viewport detection & device-mode attribute sync
// - Touch-friendly prompt label formatting (PC keeps E/R/G/Q/B/SPACE labels)
// - Virtual circular joystick (right default, left-handed toggle, NO jump on mobile)
// - Auto-hide joystick while mobile virtual keyboard is open or in minigames/studio
// - Nested drill-down mobile menu ("들어가고, 들어가고, 들어가고")
// - Mobile compact chat sheet toggle
// - Zero-delay rapid touch tap binding for Fishing / Arm Wrestling / Slap Arena
// =========================================================

export interface MobileActionOption {
  id: string;
  label: string;
  price: number;
}

export interface MobileMenuStateSnapshot {
  villageName: string;
  villageCountCurrent: number;
  villageCountMax: number;
  coinText: string;
  isMember: boolean;
  userName: string;
  userUid: string;
  incomingFriendCount: number;
  outgoingFriendCount: number;
  isFirstPerson: boolean;
  isAudioPlaying: boolean;
  isMobileChatOpen: boolean;
  currentAction: string;
  actionOptions: MobileActionOption[];
  isActionUnlocked: (id: string) => boolean;
  formatCoins: (amount: number) => string;
}

export interface MobileControllerDeps {
  byId: <T extends HTMLElement = HTMLElement>(id: string) => T;
  addEv: (
    target: Window | Document | HTMLElement,
    type: string,
    fn: EventListenerOrEventListenerObject,
    opts?: AddEventListenerOptions | boolean
  ) => void;
  escapeHtml: (s: string) => string;
  showToast: (msg: string) => void;
  markUserActive: () => void;
  onJoystickMoveStart: () => void;
  getMenuSnapshot: () => MobileMenuStateSnapshot;
  onOpenAuthOrProfile: () => void;
  onCopyUid: () => void;
  onOpenLogin: () => void;
  onOpenSignup: () => void;
  onOpenCoinWallet: () => void;
  onOpenShop: () => void;
  onOpenGarage: () => void;
  onSelectAction: (actionId: string) => void;
  onOpenFriends: () => void;
  onOpenDmList: () => void;
  onToggleMobileChat: (forceOpen?: boolean) => void;
  onCloseMobileChat: () => void;
  onOpenBlocklist: () => void;
  onOpenVillages: () => void;
  onOpenGuide: () => void;
  onToggleCamera: () => void;
  onToggleSound: () => void;
  onTakeSnapshot: () => void;
}

export interface MobileControllerApi {
  isMobileLayout: () => boolean;
  formatTouchLabel: (pcLabel: string) => string;
  getJoyVector: () => { x: number; y: number };
  getJoyPointerId: () => number | null;
  resetJoystick: () => void;
  syncTouchControlsVisibility: (shouldHideForMode: boolean) => void;
  bindFastTouchButton: (el: HTMLElement, handler: () => void) => void;
  syncStaticMobileLabels: () => void;
}

const JOY_SIDE_STORAGE_KEY = 'lv_joystick_side_v1';

export function isMobileViewport(): boolean {
  return window.innerWidth <= 960 || window.innerHeight <= 540;
}

/**
 * Strips PC keyboard prefixes/hints ONLY on mobile layouts so PC retains
 * exact keyboard shortcut copy while mobile displays clean touch labels.
 */
export function formatPromptForDevice(pcLabel: string, mobile = isMobileViewport()): string {
  if (!mobile || !pcLabel) return pcLabel;
  return pcLabel
    .replace(/^[ERGBQ]\s*키:\s*/i, '')
    .replace(/\s*·\s*Q\s*키:\s*VIP\s*추가주문/gi, '')
    .replace(/\s*·\s*B\s*키/gi, '')
    .replace(/\s*\(SPACE\s*연타\s*낚시\)/gi, '')
    .replace(/\s*\(SPACE\s*연타\)/gi, '')
    .replace(/\s*\(SPACE\)/gi, '')
    .replace(/\s*\(SHIFT\)/gi, '')
    .replace(/\s*\(ESC\)/gi, '')
    .replace(/SPACE\s*키를\s*빠르게\s*연타하세요!?/gi, '버튼을 빠르게 터치 연타하세요!')
    .replace(/SPACE\s*키를\s*연타하세요!?/gi, '버튼을 빠르게 터치 연타하세요!')
    .replace(/SPACE\s*키\(또는\s*아래\s*버튼\)를/gi, '아래 버튼을')
    .replace(/SPACE\s*키를\s*연타해/gi, '아래 버튼을 연타해')
    .replace(/SPACE\s*연타!/gi, '터치 연타!')
    .trim();
}

export function bindFastTouchButton(
  addEv: MobileControllerDeps['addEv'],
  el: HTMLElement,
  handler: () => void
) {
  let lastTouchTapAt = 0;
  addEv(el, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    if (e.pointerType !== 'touch') return;
    if ((el as HTMLButtonElement).disabled) return;
    e.preventDefault();
    lastTouchTapAt = performance.now();
    handler();
  });
  addEv(el, 'click', () => {
    if (performance.now() - lastTouchTapAt < 450) return;
    if ((el as HTMLButtonElement).disabled) return;
    handler();
  });
}

export function createMobileController(deps: MobileControllerDeps): MobileControllerApi {
  const { byId, addEv, escapeHtml, showToast } = deps;

  const mobileTouchControlsEl = byId('mobile-touch-controls');
  const joyZoneEl = byId('mobile-joystick-zone');
  const joyKnobEl = byId('mobile-joystick-knob');
  const desktopJoySideBtn = byId('btn-joystick-side-toggle');

  const mobileChatBtn = byId('btn-mobile-chat');
  const mobileMenuBtn = byId('btn-mobile-menu');
  const mobileMenuModal = byId('modal-mobile-menu');
  const mobileMenuTitleEl = byId('mmenu-title');
  const mobileMenuBackBtn = byId('btn-mmenu-back');
  const mobileMenuCloseBtn = byId('btn-mmenu-close');
  const mobileMenuStatusEl = byId('mmenu-status-bar');
  const mobileMenuListEl = byId('mmenu-list');

  let joystickSide: 'right' | 'left' =
    localStorage.getItem(JOY_SIDE_STORAGE_KEY) === 'left' ? 'left' : 'right';
  let joyPointerId: number | null = null;
  let joyVecX = 0;
  let joyVecY = 0;
  let joyOriginX = 0;
  let joyOriginY = 0;
  let textInputFocused = false;

  // Sync device mode attribute on root so CSS & JS stay 100% aligned
  function syncDeviceModeAttr() {
    const mobile = isMobileViewport();
    document.documentElement.dataset.deviceMode = mobile ? 'mobile' : 'pc';
    syncStaticMobileLabels();
  }

  function syncStaticMobileLabels() {
    const mobile = isMobileViewport();
    // Slap Arena gauge text & button
    const slapHeaderSpan = document.querySelector<HTMLElement>('.slap-gauge-header > span');
    if (slapHeaderSpan) {
      slapHeaderSpan.textContent = mobile
        ? '내 공격 턴 · 중앙 골드 존에 맞춰 터치하세요'
        : '내 공격 턴 · 중앙 골드 존에 맞춰 SPACE 키를 누르세요';
    }
    const slapStrikeBtn = document.getElementById('btn-slap-strike');
    if (slapStrikeBtn) {
      slapStrikeBtn.textContent = mobile ? '지금 타격하기!' : '타격하기 (SPACE)';
    }
    // Arm Wrestling buttons
    const armTapBtn = document.getElementById('btn-arm-tap');
    if (armTapBtn) {
      armTapBtn.textContent = mobile ? '힘주기! (터치 연타)' : '힘주기! (SPACE 연타)';
    }
    const armBurstBtn = document.getElementById('btn-arm-burst');
    if (armBurstBtn) {
      armBurstBtn.textContent = mobile ? '파워 버스트!' : '파워 버스트! (SHIFT)';
    }
    // Fishing exit button
    const fishExitBtn = document.getElementById('btn-fish-exit');
    if (fishExitBtn) {
      fishExitBtn.textContent = mobile ? '낚시 종료' : '낚시 종료 (ESC)';
    }
  }

  function applyJoystickSide(side: 'right' | 'left', persist = true) {
    joystickSide = side;
    mobileTouchControlsEl.classList.toggle('side-left', side === 'left');
    mobileTouchControlsEl.classList.toggle('side-right', side === 'right');
    desktopJoySideBtn.textContent = side === 'left' ? '조이스틱: 왼쪽' : '조이스틱: 오른쪽';
    if (persist) {
      try {
        localStorage.setItem(JOY_SIDE_STORAGE_KEY, side);
      } catch {
        /* ignore */
      }
    }
  }

  applyJoystickSide(joystickSide, false);
  syncDeviceModeAttr();
  addEv(window, 'resize', syncDeviceModeAttr);

  addEv(desktopJoySideBtn, 'click', () => {
    const nextSide = joystickSide === 'right' ? 'left' : 'right';
    applyJoystickSide(nextSide, true);
    showToast(
      nextSide === 'left'
        ? '조이스틱 위치를 왼쪽 하단(왼손잡이)으로 변경했습니다.'
        : '조이스틱 위치를 오른쪽 하단(기본)으로 변경했습니다.'
    );
  });

  function resetJoystick() {
    joyPointerId = null;
    joyVecX = 0;
    joyVecY = 0;
    joyZoneEl.classList.remove('active');
    joyKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
  }

  // Auto-hide joystick while mobile virtual keyboard is active (input/textarea focused)
  function isEditableEl(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  addEv(document, 'focusin', (ev) => {
    if (isEditableEl(ev.target)) {
      textInputFocused = true;
      mobileTouchControlsEl.classList.add('kbd-hidden');
      resetJoystick();
    }
  });

  addEv(document, 'focusout', () => {
    window.setTimeout(() => {
      if (!isEditableEl(document.activeElement)) {
        textInputFocused = false;
        mobileTouchControlsEl.classList.remove('kbd-hidden');
      }
    }, 60);
  });

  function updateJoystickFromClient(clientX: number, clientY: number) {
    const maxR = Math.max(28, joyZoneEl.clientWidth * 0.34);
    const dx = clientX - joyOriginX;
    const dy = clientY - joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, dist);
    const ratio = dist > 0.001 ? clampedDist / dist : 0;
    const kx = dx * ratio;
    const ky = dy * ratio;
    joyKnobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0px)`;

    const normMag = clampedDist / maxR;
    if (normMag < 0.13) {
      joyVecX = 0;
      joyVecY = 0;
      return;
    }
    const scaled = (normMag - 0.13) / (1 - 0.13);
    const ux = dist > 0.001 ? dx / dist : 0;
    const uy = dist > 0.001 ? dy / dist : 0;
    joyVecX = ux * scaled;
    joyVecY = -uy * scaled;

    deps.markUserActive();
    deps.onJoystickMoveStart();
  }

  addEv(joyZoneEl, 'pointerdown', (ev) => {
    const e = ev as PointerEvent;
    e.preventDefault();
    e.stopPropagation();
    const rect = joyZoneEl.getBoundingClientRect();
    joyOriginX = rect.left + rect.width * 0.5;
    joyOriginY = rect.top + rect.height * 0.5;
    joyPointerId = e.pointerId;
    joyZoneEl.classList.add('active');
    try {
      joyZoneEl.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    updateJoystickFromClient(e.clientX, e.clientY);
  });

  addEv(joyZoneEl, 'pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (joyPointerId === null || e.pointerId !== joyPointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickFromClient(e.clientX, e.clientY);
  });

  addEv(joyZoneEl, 'pointerup', (ev) => {
    const e = ev as PointerEvent;
    if (joyPointerId === null || e.pointerId !== joyPointerId) return;
    e.preventDefault();
    e.stopPropagation();
    resetJoystick();
  });

  addEv(joyZoneEl, 'pointercancel', (ev) => {
    const e = ev as PointerEvent;
    if (joyPointerId === null || e.pointerId !== joyPointerId) return;
    resetJoystick();
  });

  addEv(joyZoneEl, 'lostpointercapture', () => {
    resetJoystick();
  });

  addEv(window, 'blur', () => {
    resetJoystick();
  });

  // ==========================================
  // NESTED DRILL-DOWN MOBILE MENU
  // ==========================================
  type MobileMenuLevel = 'root' | 'account' | 'shop' | 'actions' | 'social' | 'village' | 'settings' | 'joystick';
  let mmenuStack: MobileMenuLevel[] = ['root'];

  function closeMobileMenu() {
    mobileMenuModal.classList.add('hidden');
    mmenuStack = ['root'];
  }

  function pushMobileMenu(level: MobileMenuLevel) {
    mmenuStack.push(level);
    renderMobileMenu();
  }

  function popMobileMenu() {
    if (mmenuStack.length > 1) {
      mmenuStack.pop();
      renderMobileMenu();
    } else {
      closeMobileMenu();
    }
  }

  interface MobileMenuItemSpec {
    title: string;
    sub?: string;
    badge?: string;
    badgeTone?: 'alert' | 'active' | 'muted';
    hasChevron?: boolean;
    onClick: () => void;
  }

  function renderMobileMenu() {
    const snap = deps.getMenuSnapshot();
    const cur = mmenuStack[mmenuStack.length - 1] || 'root';
    mobileMenuBackBtn.classList.toggle('hidden', mmenuStack.length <= 1);

    const titles: Record<MobileMenuLevel, string> = {
      root: '메뉴',
      account: '내 정보 · 계정',
      shop: '상점 · 캐릭터 액션',
      actions: '캐릭터 액션 (1~7)',
      social: '소셜 · 채팅',
      village: '빌리지 · 이용 가이드',
      settings: '화면 · 조작 설정',
      joystick: '조이스틱 위치 설정',
    };
    mobileMenuTitleEl.textContent = titles[cur];

    if (cur === 'root') {
      const userTxt = snap.isMember ? `${snap.userName} (${snap.userUid})` : `${snap.userName} (비회원)`;
      mobileMenuStatusEl.classList.remove('hidden');
      mobileMenuStatusEl.innerHTML = `
        <div class="mmenu-stat-chip"><strong>${escapeHtml(snap.villageName)}</strong> · 접속 ${snap.villageCountCurrent}/${snap.villageCountMax}</div>
        <div class="mmenu-stat-chip">${escapeHtml(userTxt)}</div>
        <div class="mmenu-stat-chip coin">${escapeHtml(snap.coinText)}</div>
      `;
    } else {
      mobileMenuStatusEl.classList.add('hidden');
    }

    const items: MobileMenuItemSpec[] = [];

    if (cur === 'root') {
      items.push({
        title: '내 정보 · 계정',
        sub: snap.isMember ? `${snap.userName} · 코인 지갑 · 고유코드` : '회원가입 · 로그인 · 코인 지갑',
        hasChevron: true,
        onClick: () => pushMobileMenu('account'),
      });
      items.push({
        title: '상점 · 캐릭터 액션',
        sub: '스타일 샵 · VIP 차고 · 댄스/액션 1~7',
        hasChevron: true,
        onClick: () => pushMobileMenu('shop'),
      });
      items.push({
        title: '소셜 · 채팅',
        sub: '친구 목록 · 요청함 · 1:1 대화 · 차단 관리',
        badge:
          snap.incomingFriendCount > 0
            ? String(snap.incomingFriendCount)
            : snap.outgoingFriendCount > 0
              ? `보낸 ${snap.outgoingFriendCount}`
              : undefined,
        badgeTone: snap.incomingFriendCount > 0 ? 'alert' : 'muted',
        hasChevron: true,
        onClick: () => pushMobileMenu('social'),
      });
      items.push({
        title: '빌리지 · 이용 가이드',
        sub: '런던 · 서울 · 도쿄 · 체르마트 이동 및 모바일 조작 안내',
        hasChevron: true,
        onClick: () => pushMobileMenu('village'),
      });
      items.push({
        title: '화면 · 조작 설정',
        sub: `시점 전환 · 사운드 · 조이스틱(${joystickSide === 'left' ? '왼쪽' : '오른쪽'})`,
        hasChevron: true,
        onClick: () => pushMobileMenu('settings'),
      });
    } else if (cur === 'account') {
      if (snap.isMember) {
        items.push({
          title: '내 프로필 수정',
          sub: `${snap.userName} (${snap.userUid})`,
          onClick: () => {
            closeMobileMenu();
            deps.onOpenAuthOrProfile();
          },
        });
        items.push({
          title: '내 고유코드 복사',
          sub: `코드 ${snap.userUid} 클립보드 복사`,
          onClick: () => {
            deps.onCopyUid();
            closeMobileMenu();
          },
        });
      } else {
        items.push({
          title: '기존 회원 로그인',
          sub: '휴대폰 번호 인증으로 바로 로그인',
          onClick: () => {
            closeMobileMenu();
            deps.onOpenLogin();
          },
        });
        items.push({
          title: '신규 회원가입',
          sub: '첫 가입 5,000 C 지급 · 친구/1:1 대화 해금',
          onClick: () => {
            closeMobileMenu();
            deps.onOpenSignup();
          },
        });
      }
      items.push({
        title: '코인 지갑 · 충전소',
        sub: snap.coinText || '코인 확인 및 충전',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenCoinWallet();
        },
      });
    } else if (cur === 'shop') {
      items.push({
        title: '스타일 샵',
        sub: '헤어 · 의상 · 표정 360도 커스터마이징',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenShop();
        },
      });
      items.push({
        title: 'VIP 차고',
        sub: '2인승 탈것 소환 및 랩핑 커스텀',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenGarage();
        },
      });
      items.push({
        title: '캐릭터 액션 (1~7)',
        sub: '기본 · 댄스 · 핸즈업 · 인사 · 덤블링 · 브레이크 · 공중부양',
        hasChevron: true,
        onClick: () => pushMobileMenu('actions'),
      });
    } else if (cur === 'actions') {
      snap.actionOptions.forEach((opt, idx) => {
        const locked = opt.price > 0 && !snap.isActionUnlocked(opt.id);
        const active = snap.currentAction === opt.id;
        items.push({
          title: `${idx + 1}. ${opt.label}`,
          sub: locked ? `${snap.formatCoins(opt.price)} 잠금 해제` : active ? '현재 적용 중' : '바로 실행',
          badge: active ? '사용 중' : locked ? snap.formatCoins(opt.price) : undefined,
          badgeTone: active ? 'active' : 'muted',
          onClick: () => {
            closeMobileMenu();
            deps.onSelectAction(opt.id);
          },
        });
      });
    } else if (cur === 'social') {
      items.push({
        title: '친구 목록 · 친구 요청함',
        sub: `받은 요청 ${snap.incomingFriendCount}건 · 보낸 요청 ${snap.outgoingFriendCount}건`,
        badge: snap.incomingFriendCount > 0 ? String(snap.incomingFriendCount) : undefined,
        badgeTone: 'alert',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenFriends();
        },
      });
      items.push({
        title: '1:1 대화목록',
        sub: '진행 중인 1:1 채팅 확인',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenDmList();
        },
      });
      items.push({
        title: snap.isMobileChatOpen ? '전체 채팅 닫기' : '전체 채팅 열기',
        sub: `${snap.villageName} 전체 채팅창 전환`,
        onClick: () => {
          closeMobileMenu();
          deps.onToggleMobileChat();
        },
      });
      items.push({
        title: '차단 관리',
        sub: '차단한 유저 목록 관리',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenBlocklist();
        },
      });
    } else if (cur === 'village') {
      items.push({
        title: '다른 도시 빌리지 이동',
        sub: `현재 위치: ${snap.villageName} (런던 · 서울 · 도쿄 · 체르마트)`,
        onClick: () => {
          closeMobileMenu();
          deps.onOpenVillages();
        },
      });
      items.push({
        title: '이용 가이드 · 조작법',
        sub: '빌리지 시설 안내 및 모바일 조작법',
        onClick: () => {
          closeMobileMenu();
          deps.onOpenGuide();
        },
      });
    } else if (cur === 'settings') {
      items.push({
        title: '조이스틱 위치 설정',
        sub: joystickSide === 'left' ? '현재: 왼쪽 하단 (왼손잡이)' : '현재: 오른쪽 하단 (기본)',
        badge: joystickSide === 'left' ? '왼쪽' : '오른쪽',
        badgeTone: 'active',
        hasChevron: true,
        onClick: () => pushMobileMenu('joystick'),
      });
      items.push({
        title: '시점 전환',
        sub: snap.isFirstPerson ? '현재: 1인칭 시점 (터치하여 3인칭 전환)' : '현재: 3인칭 시점 (터치하여 1인칭 전환)',
        badge: snap.isFirstPerson ? '1인칭' : '3인칭',
        badgeTone: 'muted',
        onClick: () => {
          deps.onToggleCamera();
          renderMobileMenu();
        },
      });
      items.push({
        title: '사운드 설정',
        sub: snap.isAudioPlaying ? '배경음 및 효과음 켜짐' : '배경음 및 효과음 꺼짐',
        badge: snap.isAudioPlaying ? 'ON' : 'OFF',
        badgeTone: snap.isAudioPlaying ? 'active' : 'muted',
        onClick: () => {
          deps.onToggleSound();
          renderMobileMenu();
        },
      });
      items.push({
        title: '기념 스냅샷 촬영',
        sub: '현재 3D 장면을 이미지로 저장',
        onClick: () => {
          closeMobileMenu();
          deps.onTakeSnapshot();
        },
      });
    } else if (cur === 'joystick') {
      items.push({
        title: '오른쪽 하단 (기본 · 오른손잡이)',
        sub: '오른손 엄지로 이동 조이스틱 조작, 왼손으로 화면 시야 회전',
        badge: joystickSide === 'right' ? '선택됨' : undefined,
        badgeTone: 'active',
        onClick: () => {
          applyJoystickSide('right', true);
          renderMobileMenu();
          showToast('조이스틱 위치를 오른쪽 하단(기본)으로 설정했습니다.');
        },
      });
      items.push({
        title: '왼쪽 하단 (왼손잡이)',
        sub: '왼손 엄지로 이동 조이스틱 조작, 오른손으로 화면 시야 회전',
        badge: joystickSide === 'left' ? '선택됨' : undefined,
        badgeTone: 'active',
        onClick: () => {
          applyJoystickSide('left', true);
          renderMobileMenu();
          showToast('조이스틱 위치를 왼쪽 하단(왼손잡이)으로 설정했습니다.');
        },
      });
    }

    mobileMenuListEl.innerHTML = '';
    items.forEach((it) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mmenu-item-btn';
      const badgeHtml = it.badge
        ? `<span class="mmenu-badge ${it.badgeTone || 'muted'}">${escapeHtml(it.badge)}</span>`
        : '';
      const chevHtml = it.hasChevron ? '<span class="mmenu-chev" aria-hidden="true">&gt;</span>' : '';
      btn.innerHTML = `
        <div class="mmenu-item-text">
          <div class="mmenu-item-title">${escapeHtml(it.title)}</div>
          ${it.sub ? `<div class="mmenu-item-sub">${escapeHtml(it.sub)}</div>` : ''}
        </div>
        <div class="mmenu-item-right">
          ${badgeHtml}
          ${chevHtml}
        </div>
      `;
      btn.addEventListener('click', it.onClick);
      mobileMenuListEl.appendChild(btn);
    });
  }

  addEv(mobileChatBtn, 'click', () => {
    closeMobileMenu();
    deps.onToggleMobileChat();
  });
  addEv(mobileMenuBtn, 'click', () => {
    deps.onCloseMobileChat();
    mmenuStack = ['root'];
    renderMobileMenu();
    mobileMenuModal.classList.remove('hidden');
  });
  addEv(mobileMenuBackBtn, 'click', popMobileMenu);
  addEv(mobileMenuCloseBtn, 'click', closeMobileMenu);
  addEv(mobileMenuModal, 'click', (e) => {
    if (e.target === mobileMenuModal) closeMobileMenu();
  });

  /**
   * Zero-delay rapid tap helper for mobile minigame buttons (Fishing / Arm Wrestling / Slap).
   * Touch pointers fire immediately on pointerdown with no 300ms click delay or double-tap zoom;
   * desktop mouse clicks work normally via click without double-firing.
   */
  function bindFastTouchButton(el: HTMLElement, handler: () => void) {
    let lastTouchTapAt = 0;
    addEv(el, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (e.pointerType !== 'touch') return;
      if ((el as HTMLButtonElement).disabled) return;
      e.preventDefault();
      lastTouchTapAt = performance.now();
      handler();
    });
    addEv(el, 'click', () => {
      if (performance.now() - lastTouchTapAt < 450) return;
      if ((el as HTMLButtonElement).disabled) return;
      handler();
    });
  }

  return {
    isMobileLayout: isMobileViewport,
    formatTouchLabel: (pcLabel: string) => formatPromptForDevice(pcLabel, isMobileViewport()),
    getJoyVector: () => ({ x: joyVecX, y: joyVecY }),
    getJoyPointerId: () => joyPointerId,
    resetJoystick,
    syncTouchControlsVisibility(shouldHideForMode: boolean) {
      const hide = shouldHideForMode || textInputFocused;
      if (mobileTouchControlsEl.classList.contains('mode-hidden') !== hide) {
        mobileTouchControlsEl.classList.toggle('mode-hidden', hide);
        if (hide) resetJoystick();
      }
    },
    bindFastTouchButton,
    syncStaticMobileLabels,
  };
}
