/* ==========================================================
   ĐỒNG HỒ POMODORO TUỲ CHỈNH THỜI GIAN + NHẠC TẬP TRUNG
   Hỗ trợ chỉnh số phút Làm/Nghỉ, lưu cài đặt vào localStorage,
   và phát nhạc Ambient (Web Audio API) hoặc file MP3 cá nhân.
   ========================================================== */

import { safeGetStorage, safeSetStorage, showToast } from './utils.js';

const POMO_SETTINGS_KEY = 'so_tay_pomo_settings';

let focusMins = 25;
let breakMins = 5;
let pomoMode = 'focus';
let pomoSeconds = focusMins * 60;
let pomoInterval = null;

// Trạng thái nhạc tập trung
let musicPlaying = false;
let musicTrack = 'lofi'; // 'lofi' | 'rain' | 'cafe' | 'custom'
let musicVolume = 0.45;
let audioCtx = null;
let masterGain = null;
let activeNodes = [];
let lofiLoopTimer = null;
let customAudioEl = null;
let customAudioUrl = null;

function loadPomoSettings() {
  const raw = safeGetStorage(POMO_SETTINGS_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (Number.isFinite(parsed.focusMins) && parsed.focusMins >= 1 && parsed.focusMins <= 180) {
      focusMins = Math.round(parsed.focusMins);
    }
    if (Number.isFinite(parsed.breakMins) && parsed.breakMins >= 1 && parsed.breakMins <= 60) {
      breakMins = Math.round(parsed.breakMins);
    }
    if (typeof parsed.musicTrack === 'string' && parsed.musicTrack !== 'custom') {
      musicTrack = parsed.musicTrack;
    }
    if (Number.isFinite(parsed.musicVolume) && parsed.musicVolume >= 0 && parsed.musicVolume <= 1) {
      musicVolume = parsed.musicVolume;
    }
  } catch (e) {
    // Bỏ qua lỗi parse
  }
}

function savePomoSettings() {
  safeSetStorage(POMO_SETTINGS_KEY, JSON.stringify({
    focusMins,
    breakMins,
    musicTrack: musicTrack === 'custom' ? 'lofi' : musicTrack,
    musicVolume
  }));
}

function getModeDurationSeconds(mode) {
  return (mode === 'focus' ? focusMins : breakMins) * 60;
}

function formatPomo(sec) {
  const safe = Math.max(0, sec);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function updatePomoDisplay() {
  const text = formatPomo(pomoSeconds);
  const displayEl = document.getElementById('pomoDisplay');
  const miniEl = document.getElementById('pomoMiniTime');
  if (displayEl) displayEl.textContent = text;
  if (miniEl) miniEl.textContent = text;
}

function updateModeLabels() {
  const focusLbl = document.getElementById('pomoFocusModeLabel');
  const breakLbl = document.getElementById('pomoBreakModeLabel');
  if (focusLbl) focusLbl.textContent = `Tập trung ${focusMins}p`;
  if (breakLbl) breakLbl.textContent = `Nghỉ ${breakMins}p`;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.18 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.8);
    });
  } catch (e) {
    // Trình duyệt không hỗ trợ Web Audio
  }
}

function stopPomo() {
  if (pomoInterval) {
    clearInterval(pomoInterval);
    pomoInterval = null;
  }
  const btn = document.getElementById('pomoStartPauseBtn');
  if (btn) btn.textContent = 'Bắt đầu';
}

/* ==========================================================
   BỘ PHÁT NHẠC TẬP TRUNG (WEB AUDIO AMBIENT + MP3 CÁ NHÂN)
   ========================================================== */

function ensureAudioContext() {
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = musicVolume;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function createNoiseBuffer(ctx, seconds = 3, type = 'pink') {
  const bufferSize = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const output = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  let lastOut = 0;

  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    if (type === 'brown') {
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 2.8;
    } else {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

function stopMusicInternal() {
  if (lofiLoopTimer) {
    clearInterval(lofiLoopTimer);
    lofiLoopTimer = null;
  }
  activeNodes.forEach(node => {
    try {
      if (typeof node.stop === 'function') node.stop();
      node.disconnect();
    } catch (e) {
      // Bỏ qua node đã dừng
    }
  });
  activeNodes = [];

  if (customAudioEl) {
    customAudioEl.pause();
  }
  musicPlaying = false;
  updateMusicUI();
}

function startRainSound() {
  ensureAudioContext();
  const src = audioCtx.createBufferSource();
  src.buffer = createNoiseBuffer(audioCtx, 4, 'pink');
  src.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1100;

  const gain = audioCtx.createGain();
  gain.gain.value = 0.55;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start();
  activeNodes.push(src, filter, gain);
}

function startCafeWarmSound() {
  ensureAudioContext();
  const src = audioCtx.createBufferSource();
  src.buffer = createNoiseBuffer(audioCtx, 4, 'brown');
  src.loop = true;

  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;

  const gain = audioCtx.createGain();
  gain.gain.value = 0.7;

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start();
  activeNodes.push(src, filter, gain);
}

function startLofiAmbient() {
  ensureAudioContext();
  const chords = [
    [261.63, 329.63, 392.00, 493.88],
    [220.00, 261.63, 329.63, 392.00],
    [174.61, 220.00, 261.63, 329.63],
    [196.00, 246.94, 293.66, 329.63]
  ];
  let step = 0;

  const playChord = () => {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;
    const notes = chords[step % chords.length];
    step += 1;

    notes.forEach(freq => {
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.9);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.7);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(now);
      osc.stop(now + 3.8);
    });
  };

  playChord();
  lofiLoopTimer = setInterval(playChord, 3500);
}

function startMusicInternal() {
  stopMusicInternal();

  if (musicTrack === 'custom') {
    if (!customAudioEl || !customAudioUrl) {
      showToast('Hãy chọn một file nhạc (.mp3 / .wav) trước nhé!', '🎵');
      return;
    }
    customAudioEl.volume = musicVolume;
    customAudioEl.play().then(() => {
      musicPlaying = true;
      updateMusicUI();
    }).catch(() => {
      showToast('Không thể phát file nhạc này.', '⚠️');
    });
    return;
  }

  if (musicTrack === 'rain') startRainSound();
  else if (musicTrack === 'cafe') startCafeWarmSound();
  else startLofiAmbient();

  musicPlaying = true;
  updateMusicUI();
}

function updateMusicUI() {
  const btn = document.getElementById('musicToggleBtn');
  const miniBadge = document.getElementById('pomoMiniMusicBadge');
  if (btn) {
    if (musicPlaying) {
      btn.textContent = '⏸ Tạm dừng';
      btn.className = 'font-mali font-bold text-xs bg-petalRouge text-white border border-petalRouge px-2.5 py-1 rounded-full transition active:scale-95';
    } else {
      btn.textContent = '▶ Phát nhạc';
      btn.className = 'font-mali font-bold text-xs bg-pastelMint hover:bg-[#dce8bf] text-ink border border-[#bfd499] px-2.5 py-1 rounded-full transition active:scale-95';
    }
  }
  if (miniBadge) {
    miniBadge.classList.toggle('hidden', !musicPlaying);
  }
}

export function initPomodoro() {
  loadPomoSettings();
  pomoSeconds = getModeDurationSeconds(pomoMode);

  const focusInput = document.getElementById('pomoFocusMinsInput');
  const breakInput = document.getElementById('pomoBreakMinsInput');
  if (focusInput) focusInput.value = String(focusMins);
  if (breakInput) breakInput.value = String(breakMins);

  updateModeLabels();
  updatePomoDisplay();

  const handleDurationChange = () => {
    const fVal = Math.min(180, Math.max(1, parseInt(focusInput?.value, 10) || 25));
    const bVal = Math.min(60, Math.max(1, parseInt(breakInput?.value, 10) || 5));
    focusMins = fVal;
    breakMins = bVal;
    if (focusInput) focusInput.value = String(focusMins);
    if (breakInput) breakInput.value = String(breakMins);

    updateModeLabels();
    savePomoSettings();

    if (!pomoInterval) {
      pomoSeconds = getModeDurationSeconds(pomoMode);
      updatePomoDisplay();
    }
  };

  focusInput?.addEventListener('change', handleDurationChange);
  breakInput?.addEventListener('change', handleDurationChange);

  document.getElementById('pomoStartPauseBtn')?.addEventListener('click', () => {
    if (pomoInterval) {
      stopPomo();
    } else {
      document.getElementById('pomoStartPauseBtn').textContent = 'Tạm dừng';
      pomoInterval = setInterval(() => {
        pomoSeconds--;
        updatePomoDisplay();
        if (pomoSeconds <= 0) {
          stopPomo();
          playGentleChime();
          showToast(
            pomoMode === 'focus'
              ? `Hết ${focusMins} phút tập trung rồi, nghỉ ${breakMins} phút nhé!`
              : 'Hết giờ nghỉ, quay lại làm việc thôi!',
            '🍅'
          );
        }
      }, 1000);
    }
  });

  document.getElementById('pomoResetBtn')?.addEventListener('click', () => {
    stopPomo();
    pomoSeconds = getModeDurationSeconds(pomoMode);
    updatePomoDisplay();
  });

  document.querySelectorAll('.pomo-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      stopPomo();
      pomoMode = btn.dataset.pomoMode;
      pomoSeconds = getModeDurationSeconds(pomoMode);
      updatePomoDisplay();
      document.querySelectorAll('.pomo-mode-btn').forEach(b => {
        b.className = 'pomo-mode-btn py-1 rounded-lg text-inkLight hover:text-ink transition';
      });
      btn.className = 'pomo-mode-btn py-1 rounded-lg bg-white text-petalRouge shadow-sm transition';
    });
  });

  document.getElementById('pomoMinimizeBtn')?.addEventListener('click', () => {
    document.getElementById('pomoExpandedCard')?.classList.add('hidden');
    const pill = document.getElementById('pomoCollapsedBtn');
    if (pill) {
      pill.classList.remove('hidden');
      pill.classList.add('flex');
    }
  });

  document.getElementById('pomoCollapsedBtn')?.addEventListener('click', () => {
    const pill = document.getElementById('pomoCollapsedBtn');
    if (pill) {
      pill.classList.add('hidden');
      pill.classList.remove('flex');
    }
    document.getElementById('pomoExpandedCard')?.classList.remove('hidden');
  });

  // Sự kiện Nhạc tập trung
  const trackSel = document.getElementById('musicTrackSelect');
  const customRow = document.getElementById('customMusicRow');
  const customInput = document.getElementById('customMusicFileInput');
  const pickCustomBtn = document.getElementById('pickCustomMusicBtn');
  const customNameEl = document.getElementById('customMusicFileName');
  const volInput = document.getElementById('musicVolumeInput');
  const volLabel = document.getElementById('musicVolumeLabel');

  if (trackSel) trackSel.value = musicTrack;
  if (volInput) volInput.value = String(Math.round(musicVolume * 100));
  if (volLabel) volLabel.textContent = `${Math.round(musicVolume * 100)}%`;

  trackSel?.addEventListener('change', (e) => {
    musicTrack = e.target.value;
    if (customRow) {
      customRow.classList.toggle('hidden', musicTrack !== 'custom');
      customRow.classList.toggle('flex', musicTrack === 'custom');
    }
    savePomoSettings();
    if (musicPlaying) {
      startMusicInternal();
    }
  });

  pickCustomBtn?.addEventListener('click', () => customInput?.click());
  customInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    customAudioUrl = URL.createObjectURL(file);
    if (!customAudioEl) {
      customAudioEl = new Audio();
      customAudioEl.loop = true;
    }
    customAudioEl.src = customAudioUrl;
    if (customNameEl) customNameEl.textContent = file.name;
    musicTrack = 'custom';
    if (trackSel) trackSel.value = 'custom';
    startMusicInternal();
    showToast(`Đang phát: ${file.name}`, '🎵');
  });

  document.getElementById('musicToggleBtn')?.addEventListener('click', () => {
    if (musicPlaying) {
      stopMusicInternal();
    } else {
      startMusicInternal();
    }
  });

  volInput?.addEventListener('input', (e) => {
    const pct = parseInt(e.target.value, 10) || 0;
    musicVolume = pct / 100;
    if (volLabel) volLabel.textContent = `${pct}%`;
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(musicVolume, audioCtx.currentTime, 0.05);
    }
    if (customAudioEl) {
      customAudioEl.volume = musicVolume;
    }
    savePomoSettings();
  });
}
