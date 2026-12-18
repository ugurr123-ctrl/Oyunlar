import React, { useState } from 'react';
import { ArrowRight, Dices, Layers, Scale, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { ActiveView } from './types/party';
import { soundFX } from './utils/sound';
import { BlokEkibiGame } from './games/blokEkibi/BlokEkibiGame';
import { KuleKapismasiGame } from './games/kuleKapismasi/KuleKapismasiGame';
import { RenkKapismasiGame } from './games/renkKapismasi/RenkKapismasiGame';
import { DominoGame } from './games/domino/DominoGame';

const BLOK_COVER_SRC = '/src/assets/images/blok_ekibi_cover_1797546133413.jpg';
const KULE_COVER_SRC = '/src/assets/images/kule_kapismasi_cover_1797546134414.jpg';
const RENK_COVER_SRC = '/src/assets/images/renk_kapismasi_cover_1797548593203.jpg';
const DOMINO_COVER_SRC = '/src/assets/images/domino_cover_1797548595469.jpg';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('hub');
  const [muted, setMuted] = useState<boolean>(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const handleToggleMute = () => {
    const nextMuted = soundFX.toggleMute();
    setMuted(nextMuted);
  };

  const markImgErr = (key: string) => {
    setImgErrors((prev) => ({ ...prev, [key]: true }));
  };

  if (activeView === 'blok-ekibi') {
    return (
      <BlokEkibiGame
        onBackToHub={() => setActiveView('hub')}
        muted={muted}
        onToggleMute={handleToggleMute}
      />
    );
  }

  if (activeView === 'kule-kapismasi') {
    return (
      <KuleKapismasiGame
        onBackToHub={() => setActiveView('hub')}
        muted={muted}
        onToggleMute={handleToggleMute}
      />
    );
  }

  if (activeView === 'renk-kapismasi') {
    return (
      <RenkKapismasiGame
        onBackToHub={() => setActiveView('hub')}
        muted={muted}
        onToggleMute={handleToggleMute}
      />
    );
  }

  if (activeView === 'domino') {
    return (
      <DominoGame
        onBackToHub={() => setActiveView('hub')}
        muted={muted}
        onToggleMute={handleToggleMute}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#0E1015] text-[#F4F5F7] flex flex-col overflow-x-hidden">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0E1015]/90 backdrop-blur-md border-b border-white/8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#oyunlar"
            className="font-display font-extrabold text-xl tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Party Box
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => setActiveView('blok-ekibi')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Blok Ekibi
            </button>
            <button
              type="button"
              onClick={() => setActiveView('kule-kapismasi')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kule Kapışması
            </button>
            <button
              type="button"
              onClick={() => setActiveView('renk-kapismasi')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Renk Kapışması
            </button>
            <button
              type="button"
              onClick={() => setActiveView('domino')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Domino
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
              className="min-h-[44px] px-3.5 rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{muted ? 'Sessiz' : 'Ses Açık'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-11 space-y-10">
        {/* Focused Editorial Intro */}
        <section className="max-w-2xl space-y-2.5">
          <p className="text-xs sm:text-sm font-medium text-slate-400">
            Yerel Oynanabilir Önizleme · 4 Ayrı Mobil Oyun · Çevrimdışı Test
          </p>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1]">
            Party Box oyun vitrini
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Blok Ekibi, Kule Kapışması, Renk Kapışması ve Domino oyunlarının her biri kendine özgü
            masa hissi, malzeme dili ve kurallarıyla hemen oynanabilir yerel önizleme olarak
            hazırlandı.
          </p>
        </section>

        {/* Four Distinct Game Cards (1 col mobile / 2x2 desktop) */}
        <section id="oyunlar" className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-7 items-stretch">
          {/* Card 1: BLOK EKİBİ */}
          <article className="group rounded-3xl border border-[#234368] bg-[#0B192E] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0E2442]">
                {!imgErrors.blok ? (
                  <img
                    src={BLOK_COVER_SRC}
                    alt="Blok Ekibi mimari blok kulesi"
                    referrerPolicy="no-referrer"
                    onError={() => markImgErr('blok')}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0F2747] to-[#1D4E89] text-sky-200">
                    <Layers className="w-10 h-10" />
                    <span className="font-display font-bold text-lg">Blok Ekibi</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B192E] via-[#0B192E]/25 to-transparent" />
              </div>

              <div className="p-5 sm:p-6 space-y-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-sky-300">
                    Sonsuz Takım Modu · Satır Temizleme · Artan Zorluk
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">Blok Ekibi</h2>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">
                  Ekipçe tek alanda sırayla blok yerleştirin. Yatay satır dolduğunda klasik blok
                  oyunu gibi temizlenip kombo puanı kazandırır; tempo hızlanırken tavana değmeden
                  rekor kırın.
                </p>

                <div className="pt-2 border-t border-[#1C3657] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-400">Akış</div>
                    <div className="font-semibold text-white mt-0.5">Sonsuz Tempo</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Kural</div>
                    <div className="font-semibold text-white mt-0.5">Satır Temizle</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Zorluk</div>
                    <div className="font-semibold text-white mt-0.5">Artan Hız</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 pb-5 sm:pb-6">
              <button
                type="button"
                onClick={() => setActiveView('blok-ekibi')}
                className="w-full min-h-[48px] rounded-2xl bg-sky-400 hover:bg-sky-300 active:scale-[0.99] text-slate-950 font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>Blok Ekibini Oyna</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Card 2: KULE KAPIŞMASI */}
          <article className="group rounded-3xl border border-[#4D392B] bg-[#1B1410] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#261B14]">
                {!imgErrors.kule ? (
                  <img
                    src={KULE_COVER_SRC}
                    alt="Kule Kapışması ahşap, pirinç ve mermer şekil kulesi"
                    referrerPolicy="no-referrer"
                    onError={() => markImgErr('kule')}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#2B1E16] to-[#4A3323] text-amber-200">
                    <Scale className="w-10 h-10" />
                    <span className="font-display font-bold text-lg">Kule Kapışması</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#1B1410] via-[#1B1410]/25 to-transparent" />
              </div>

              <div className="p-5 sm:p-6 space-y-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-amber-400">
                    Sabit Zemin · 12 Farklı Şekil · Yükseklik Yarışı
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    Kule Kapışması
                  </h2>
                </div>

                <p className="text-sm text-stone-300 leading-relaxed">
                  L-Köşe, T-Kemer, U-Köprü, Üçgen Prizma, Zikzak ve Altın Külçe gibi 12 farklı
                  şekli döndürüp üst üste yerleştirin. 5 metrelik gökyüzü eşiklerini geçip zirve
                  rekoru kırın!
                </p>

                <div className="pt-2 border-t border-[#382A21] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-stone-400">Şekiller</div>
                    <div className="font-semibold text-white mt-0.5">12 Geometri</div>
                  </div>
                  <div>
                    <div className="text-stone-400">Hedef</div>
                    <div className="font-semibold text-white mt-0.5">Zirve &amp; Rekor</div>
                  </div>
                  <div>
                    <div className="text-stone-400">Turlar</div>
                    <div className="font-semibold text-white mt-0.5">1 / 5 / 10 / 20</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 pb-5 sm:pb-6">
              <button
                type="button"
                onClick={() => setActiveView('kule-kapismasi')}
                className="w-full min-h-[48px] rounded-2xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-stone-950 font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>Kule Kapışmasını Oyna</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Card 3: RENK KAPIŞMASI */}
          <article className="group rounded-3xl border border-[#1E4A46] bg-[#0A201F] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0D2A28]">
                {!imgErrors.renk ? (
                  <img
                    src={RENK_COVER_SRC}
                    alt="Renk Kapışması özgün simgeli kart masası"
                    referrerPolicy="no-referrer"
                    onError={() => markImgErr('renk')}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#0F2F2D] to-[#1B4F4A] text-teal-200">
                    <Sparkles className="w-10 h-10" />
                    <span className="font-display font-bold text-lg">Renk Kapışması</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A201F] via-[#0A201F]/25 to-transparent" />
              </div>

              <div className="p-5 sm:p-6 space-y-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-teal-300">
                    2–6 Koltuk · 4 Renk &amp; Simge · Son Kart Çağrısı
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    Renk Kapışması
                  </h2>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">
                  Kadife kart masasında 1 insan ve botlara karşı yarış. Aynı renk, sayı veya
                  sembolü eşleştir; Yön Değiştir, Sıra Atlat, +2 ve Renk Seç jokerleriyle elini
                  ilk bitir.
                </p>

                <div className="pt-2 border-t border-[#1A3E3B] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-slate-400">Masa</div>
                    <div className="font-semibold text-white mt-0.5">2–6 Koltuk</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Özel Kart</div>
                    <div className="font-semibold text-white mt-0.5">Yön · Atla · +2</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Kural</div>
                    <div className="font-semibold text-white mt-0.5">Son Kart!</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 pb-5 sm:pb-6">
              <button
                type="button"
                onClick={() => setActiveView('renk-kapismasi')}
                className="w-full min-h-[48px] rounded-2xl bg-[#E8C476] hover:bg-[#F3D591] active:scale-[0.99] text-[#091817] font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>Renk Kapışmasını Oyna</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>

          {/* Card 4: DOMİNO */}
          <article className="group rounded-3xl border border-[#4D3726] bg-[#1C140F] overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
            <div>
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#261B13]">
                {!imgErrors.domino ? (
                  <img
                    src={DOMINO_COVER_SRC}
                    alt="Domino maun masa üzerinde fildişi 28 taşlık set"
                    referrerPolicy="no-referrer"
                    onError={() => markImgErr('domino')}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#2B1F16] to-[#13422D] text-emerald-200">
                    <Dices className="w-10 h-10" />
                    <span className="font-display font-bold text-lg">Domino</span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#1C140F] via-[#1C140F]/25 to-transparent" />
              </div>

              <div className="p-5 sm:p-6 space-y-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-medium text-emerald-300">
                    0–6 Klasik 28 Taş · Düello, Serbest &amp; 2’ye 2 Eşli
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">Domino</h2>
                </div>

                <p className="text-sm text-stone-300 leading-relaxed">
                  Maun ve yeşil çuha masada fildişi taşları zincirin doğru ucuna eşleştir. İki uç
                  da açıksa ucunu seç; stok çekme, pas, kilitli masa hesaplaması ve rövanş eksiksiz
                  çalışır.
                </p>

                <div className="pt-2 border-t border-[#3B2A1E] grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <div className="text-stone-400">Set</div>
                    <div className="font-semibold text-white mt-0.5">28 Taş (0–6)</div>
                  </div>
                  <div>
                    <div className="text-stone-400">Modlar</div>
                    <div className="font-semibold text-white mt-0.5">2 / 3 / 4 · 2v2</div>
                  </div>
                  <div>
                    <div className="text-stone-400">Kilitli Masa</div>
                    <div className="font-semibold text-white mt-0.5">En Az Nokta</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 pb-5 sm:pb-6">
              <button
                type="button"
                onClick={() => setActiveView('domino')}
                className="w-full min-h-[48px] rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-[#071A11] font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>Domino Oyna</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </article>
        </section>
      </main>
    </div>
  );
}
