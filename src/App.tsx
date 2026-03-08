/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  ShoppingBag, 
  Utensils, 
  RefreshCw, 
  Egg, 
  Trophy, 
  X, 
  ChevronRight,
  Clock
} from 'lucide-react';

// --- Types & Constants ---

interface Upgrade {
  id: string;
  name: string;
  emoji: string;
  baseCost: number;
  baseEarnings: number;
}

interface Skin {
  id: string;
  name: string;
  emoji: string;
  rarity: 'Common' | 'Rare' | 'Epic' | 'Mythic';
  multiplier: number;
}

const UPGRADES: Upgrade[] = [
  { id: 'milk', name: 'Strawberry Milk', emoji: '🍓🥛', baseCost: 50, baseEarnings: 1 },
  { id: 'dust', name: 'Fairy Dust', emoji: '✨🧚', baseCost: 500, baseEarnings: 10 },
  { id: 'pillow', name: 'Cloud Pillow', emoji: '☁️🛌', baseCost: 5000, baseEarnings: 150 },
];

const SKINS: Skin[] = [
  { id: 'mochi', name: 'Mochi', emoji: '🍡', rarity: 'Common', multiplier: 1 },
  { id: 'blob', name: 'Blob', emoji: '💧', rarity: 'Common', multiplier: 1 },
  { id: 'bunny', name: 'Bunny', emoji: '🐰', rarity: 'Rare', multiplier: 2 },
  { id: 'bear', name: 'Ice Bear', emoji: '🐻❄️', rarity: 'Epic', multiplier: 5 },
  { id: 'dragon', name: 'Dragon', emoji: '🐉', rarity: 'Mythic', multiplier: 10 },
];

interface Particle {
  id: number;
  x: number;
  y: number;
  emoji: string;
}

interface Quest {
  id: string;
  text: string;
  target: number;
  current: number;
  reward: number;
  claimed: boolean;
}

// --- Audio Service ---

class AudioService {
  private ctx: AudioContext | null = null;

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
  }

  play(type: 'click' | 'upgrade' | 'reward' | 'error') {
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);

    const now = this.ctx.currentTime;

    switch (type) {
      case 'click':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(800, now);
        osc.frequency.exponentialRampToValueAtTime(100, now + 0.1);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      case 'upgrade':
        [440, 554, 659].forEach((freq, i) => {
          const o = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(freq, now + i * 0.1);
          g.gain.setValueAtTime(0.2, now + i * 0.1);
          g.gain.exponentialRampToValueAtTime(0.01, now + i * 0.1 + 0.2);
          o.connect(g);
          g.connect(this.ctx!.destination);
          o.start(now + i * 0.1);
          o.stop(now + i * 0.1 + 0.2);
        });
        break;
      case 'reward':
        [523, 659, 783, 1046].forEach((freq, i) => {
          const o = this.ctx!.createOscillator();
          const g = this.ctx!.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(freq, now + i * 0.05);
          g.gain.setValueAtTime(0.2, now + i * 0.05);
          g.gain.exponentialRampToValueAtTime(0.01, now + i * 0.05 + 0.3);
          o.connect(g);
          g.connect(this.ctx!.destination);
          o.start(now + i * 0.05);
          o.stop(now + i * 0.05 + 0.3);
        });
        break;
      case 'error':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now);
        osc.frequency.linearRampToValueAtTime(100, now + 0.2);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.2);
        break;
    }
  }
}

const audio = new AudioService();

// --- Main Component ---

export default function App() {
  // Game State
  const [starDrops, setStarDrops] = useState(0);
  const [totalClicks, setTotalClicks] = useState(0);
  const [hunger, setHunger] = useState(100);
  const [upgrades, setUpgrades] = useState<Record<string, number>>({ milk: 0, dust: 0, pillow: 0 });
  const [unlockedSkins, setUnlockedSkins] = useState<string[]>(['mochi']);
  const [activeSkinId, setActiveSkinId] = useState('mochi');
  const [particles, setParticles] = useState<Particle[]>([]);
  const [isSquashing, setIsSquashing] = useState(false);
  const [lastSave, setLastSave] = useState(Date.now());
  const [offlineEarnings, setOfflineEarnings] = useState<number | null>(null);
  const [multiplier2xUntil, setMultiplier2xUntil] = useState<number>(0);
  const [lastSpinTime, setLastSpinTime] = useState<number>(0);

  // UI State
  const [activeTab, setActiveTab] = useState<'shop' | 'quests' | 'skins'>('shop');
  const [showWheel, setShowWheel] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelRotation, setWheelRotation] = useState(0);
  const [hatching, setHatching] = useState(false);

  // Quests State
  const [quests, setQuests] = useState<Quest[]>([
    { id: 'click100', text: 'Click 100 times', target: 100, current: 0, reward: 500, claimed: false },
    { id: 'buy2', text: 'Buy 2 Upgrades', target: 2, current: 0, reward: 500, claimed: false },
    { id: 'feed1', text: 'Feed Pet 1 time', target: 1, current: 0, reward: 500, claimed: false },
  ]);

  const activeSkin = SKINS.find(s => s.id === activeSkinId) || SKINS[0];
  const isSad = hunger < 20;
  const is2xActive = multiplier2xUntil > Date.now();

  const getAutoEarnings = useCallback(() => {
    let total = 0;
    UPGRADES.forEach(u => {
      total += u.baseEarnings * (upgrades[u.id] || 0);
    });
    if (isSad) total *= 0.5;
    if (is2xActive) total *= 2;
    return total;
  }, [upgrades, isSad, is2xActive]);

  const getClickPower = useCallback(() => {
    let power = 1 * activeSkin.multiplier;
    if (is2xActive) power *= 2;
    return power;
  }, [activeSkin, is2xActive]);

  // --- Effects ---

  // Load Game
  useEffect(() => {
    const saved = localStorage.getItem('kawaii_mochi_save');
    if (saved) {
      const data = JSON.parse(saved);
      setStarDrops(data.starDrops || 0);
      setTotalClicks(data.totalClicks || 0);
      setHunger(data.hunger || 100);
      setUpgrades(data.upgrades || { milk: 0, dust: 0, pillow: 0 });
      setUnlockedSkins(data.unlockedSkins || ['mochi']);
      setActiveSkinId(data.activeSkinId || 'mochi');
      setLastSpinTime(data.lastSpinTime || 0);
      setMultiplier2xUntil(data.multiplier2xUntil || 0);
      setQuests(data.quests || quests);

      // Offline Earnings
      const now = Date.now();
      const secondsPassed = Math.floor((now - data.lastTimestamp) / 1000);
      if (secondsPassed > 10) {
        // Recalculate earnings based on loaded upgrades
        let tempEarnings = 0;
        UPGRADES.forEach(u => {
          tempEarnings += u.baseEarnings * (data.upgrades[u.id] || 0);
        });
        // Hunger would have dropped too, but let's simplify and use 50% if they were already sad
        if (data.hunger < 20) tempEarnings *= 0.5;
        const earned = secondsPassed * tempEarnings;
        if (earned > 0) setOfflineEarnings(earned);
      }
    }
  }, []);

  // Save Game
  useEffect(() => {
    const interval = setInterval(() => {
      const data = {
        starDrops,
        totalClicks,
        hunger,
        upgrades,
        unlockedSkins,
        activeSkinId,
        lastSpinTime,
        multiplier2xUntil,
        quests,
        lastTimestamp: Date.now()
      };
      localStorage.setItem('kawaii_mochi_save', JSON.stringify(data));
      setLastSave(Date.now());
    }, 2000);
    return () => clearInterval(interval);
  }, [starDrops, totalClicks, hunger, upgrades, unlockedSkins, activeSkinId, lastSpinTime, multiplier2xUntil, quests]);

  // Game Loop (Earnings & Hunger)
  useEffect(() => {
    const interval = setInterval(() => {
      setStarDrops(prev => prev + getAutoEarnings());
      setHunger(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [getAutoEarnings]);

  // --- Handlers ---

  const handlePetClick = (e: React.MouseEvent) => {
    audio.play('click');
    const power = getClickPower();
    setStarDrops(prev => prev + power);
    setTotalClicks(prev => prev + 1);
    setIsSquashing(true);
    setTimeout(() => setIsSquashing(false), 100);

    // Particles
    const newParticle: Particle = {
      id: Date.now(),
      x: e.clientX,
      y: e.clientY,
      emoji: ['💖', '✨', '🎵', '⭐'][Math.floor(Math.random() * 4)]
    };
    setParticles(prev => [...prev, newParticle]);
    setTimeout(() => {
      setParticles(prev => prev.filter(p => p.id !== newParticle.id));
    }, 1000);

    // Quest progress
    updateQuestProgress('click100', 1);
  };

  const updateQuestProgress = (id: string, amount: number) => {
    setQuests(prev => prev.map(q => {
      if (q.id === id && !q.claimed) {
        return { ...q, current: Math.min(q.target, q.current + amount) };
      }
      return q;
    }));
  };

  const buyUpgrade = (id: string) => {
    const upgrade = UPGRADES.find(u => u.id === id)!;
    const count = upgrades[id] || 0;
    const cost = Math.floor(upgrade.baseCost * Math.pow(1.15, count));

    if (starDrops >= cost) {
      audio.play('upgrade');
      setStarDrops(prev => prev - cost);
      setUpgrades(prev => ({ ...prev, [id]: count + 1 }));
      updateQuestProgress('buy2', 1);
    } else {
      audio.play('error');
    }
  };

  const feedPet = () => {
    const cost = 100;
    if (starDrops >= cost) {
      audio.play('reward');
      setStarDrops(prev => prev - cost);
      setHunger(100);
      updateQuestProgress('feed1', 1);
    } else {
      audio.play('error');
    }
  };

  const hatchEgg = () => {
    const cost = 2000;
    if (starDrops >= cost && !hatching) {
      setStarDrops(prev => prev - cost);
      setHatching(true);
      audio.play('click');
      
      setTimeout(() => {
        const rand = Math.random() * 100;
        let selected: Skin;
        if (rand < 70) selected = SKINS.find(s => s.id === 'blob')!;
        else if (rand < 90) selected = SKINS.find(s => s.id === 'bunny')!;
        else if (rand < 99) selected = SKINS.find(s => s.id === 'bear')!;
        else selected = SKINS.find(s => s.id === 'dragon')!;

        if (!unlockedSkins.includes(selected.id)) {
          setUnlockedSkins(prev => [...prev, selected.id]);
        }
        setActiveSkinId(selected.id);
        setHatching(false);
        audio.play('reward');
      }, 2000);
    } else if (starDrops < cost) {
      audio.play('error');
    }
  };

  const spinWheel = () => {
    if (isSpinning) return;
    const now = Date.now();
    const cooldown = 5 * 60 * 1000; // 5 minutes
    if (now - lastSpinTime < cooldown) {
      audio.play('error');
      return;
    }

    setIsSpinning(true);
    const extraSpins = 5 + Math.floor(Math.random() * 5);
    const newRotation = wheelRotation + extraSpins * 360 + Math.floor(Math.random() * 360);
    setWheelRotation(newRotation);

    setTimeout(() => {
      setIsSpinning(false);
      setLastSpinTime(Date.now());
      audio.play('reward');
      
      // Determine reward based on final rotation
      const normalized = (newRotation % 360);
      // 4 segments: 10, 100, 1000, 2x
      if (normalized < 90) setStarDrops(prev => prev + 10);
      else if (normalized < 180) setStarDrops(prev => prev + 100);
      else if (normalized < 270) setStarDrops(prev => prev + 1000);
      else setMultiplier2xUntil(Date.now() + 60 * 1000);
    }, 4000);
  };

  const claimQuest = (id: string) => {
    const quest = quests.find(q => q.id === id);
    if (quest && quest.current >= quest.target && !quest.claimed) {
      audio.play('reward');
      setStarDrops(prev => prev + quest.reward);
      setQuests(prev => prev.map(q => q.id === id ? { ...q, claimed: true } : q));
    }
  };

  const getSpinCooldown = () => {
    const remaining = Math.max(0, (5 * 60 * 1000) - (Date.now() - lastSpinTime));
    const mins = Math.floor(remaining / 60000);
    const secs = Math.floor((remaining % 60000) / 1000);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // --- Render Helpers ---

  const renderUpgrade = (u: Upgrade) => {
    const count = upgrades[u.id] || 0;
    const cost = Math.floor(u.baseCost * Math.pow(1.15, count));
    return (
      <button 
        key={u.id}
        onClick={() => buyUpgrade(u.id)}
        className="w-full glass rounded-2xl p-4 flex items-center justify-between transition-all hover:bg-white/60 mb-3"
      >
        <div className="flex items-center gap-3">
          <span className="text-3xl">{u.emoji}</span>
          <div className="text-left">
            <div className="font-bold text-sm">{u.name}</div>
            <div className="text-xs text-gray-500">+{u.baseEarnings}/sec • Owned: {count}</div>
          </div>
        </div>
        <div className="font-bold text-pink-500 flex items-center gap-1">
          {cost.toLocaleString()} ✨
        </div>
      </button>
    );
  };

  return (
    <div className="relative h-screen w-screen flex flex-col items-center overflow-hidden p-4">
      {/* Header Stats */}
      <div className="w-full max-w-md flex flex-col items-center mt-4">
        <motion.div 
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="glass rounded-full px-8 py-3 flex items-center gap-2 mb-2"
        >
          <Sparkles className="text-yellow-400 w-6 h-6" />
          <span className="text-3xl font-bold text-glow text-white">
            {Math.floor(starDrops).toLocaleString()}
          </span>
          <span className="text-xl text-white/80">✨</span>
        </motion.div>
        <div className="text-xs text-white/70 font-medium">
          Earnings: {getAutoEarnings().toLocaleString()}/sec • Click: {getClickPower().toLocaleString()}
        </div>
      </div>

      {/* Main Pet Area */}
      <div className="flex-1 w-full flex flex-col items-center justify-center relative pet-container">
        {/* Hunger Bar */}
        <div className="w-48 h-4 bg-black/10 rounded-full mb-4 overflow-hidden glass relative">
          <motion.div 
            className={`h-full ${hunger > 50 ? 'bg-green-400' : hunger > 20 ? 'bg-yellow-400' : 'bg-red-400'}`}
            animate={{ width: `${hunger}%` }}
            transition={{ type: 'spring', stiffness: 50 }}
          />
          <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white uppercase tracking-wider">
            Hunger: {hunger}%
          </div>
        </div>

        {/* The Pet */}
        <div className="relative">
          <AnimatePresence>
            {is2xActive && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                className="absolute -top-12 left-1/2 -translate-x-1/2 bg-yellow-400 text-white px-3 py-1 rounded-full text-xs font-bold shadow-lg z-10 whitespace-nowrap"
              >
                🔥 2X EARNINGS!
              </motion.div>
            )}
          </AnimatePresence>
          
          <div 
            onClick={handlePetClick}
            className={`pet-emoji text-[120px] sm:text-[160px] ${isSquashing ? 'squash' : ''} ${hatching ? 'animate-shake' : ''} ${!isSad && !hatching ? 'animate-bounce' : ''}`}
            style={{ animationDuration: isSad ? '0s' : '2s' }}
          >
            {hatching ? '🥚' : isSad ? '🥺' : activeSkin.emoji}
          </div>
        </div>

        {/* Feed Button */}
        <button 
          onClick={feedPet}
          className="mt-6 bg-green-400 hover:bg-green-500 text-white px-6 py-2 rounded-full font-bold shadow-lg flex items-center gap-2 transition-all"
        >
          <Utensils size={18} /> Feed Pet (100 ✨)
        </button>
      </div>

      {/* Particles */}
      {particles.map(p => (
        <div key={p.id} className="particle" style={{ left: p.x, top: p.y }}>
          {p.emoji}
        </div>
      ))}

      {/* Bottom Panel */}
      <div className="w-full max-w-md glass rounded-t-[40px] p-6 pb-8 flex flex-col gap-4 max-h-[45vh]">
        {/* Tabs */}
        <div className="flex justify-around border-b border-white/20 pb-4">
          <button 
            onClick={() => setActiveTab('shop')}
            className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'shop' ? 'text-pink-500 scale-110' : 'text-gray-400'}`}
          >
            <ShoppingBag size={24} />
            <span className="text-[10px] font-bold uppercase">Shop</span>
          </button>
          <button 
            onClick={() => setActiveTab('quests')}
            className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'quests' ? 'text-pink-500 scale-110' : 'text-gray-400'}`}
          >
            <Trophy size={24} />
            <span className="text-[10px] font-bold uppercase">Quests</span>
          </button>
          <button 
            onClick={() => setActiveTab('skins')}
            className={`flex flex-col items-center gap-1 transition-all ${activeTab === 'skins' ? 'text-pink-500 scale-110' : 'text-gray-400'}`}
          >
            <Egg size={24} />
            <span className="text-[10px] font-bold uppercase">Skins</span>
          </button>
          <button 
            onClick={() => setShowWheel(true)}
            className="flex flex-col items-center gap-1 text-gray-400 hover:text-pink-500"
          >
            <RefreshCw size={24} />
            <span className="text-[10px] font-bold uppercase">Spin</span>
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-1">
          {activeTab === 'shop' && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              {UPGRADES.map(renderUpgrade)}
            </div>
          )}

          {activeTab === 'quests' && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              {quests.map(q => (
                <div key={q.id} className="glass rounded-2xl p-4 flex items-center justify-between mb-3">
                  <div className="text-left">
                    <div className="font-bold text-sm">{q.text}</div>
                    <div className="w-32 h-2 bg-black/10 rounded-full mt-1 overflow-hidden">
                      <div className="h-full bg-pink-400" style={{ width: `${(q.current / q.target) * 100}%` }} />
                    </div>
                    <div className="text-[10px] text-gray-500 mt-1">{q.current} / {q.target}</div>
                  </div>
                  <button 
                    disabled={q.current < q.target || q.claimed}
                    onClick={() => claimQuest(q.id)}
                    className={`px-4 py-1 rounded-full text-xs font-bold transition-all ${q.claimed ? 'bg-gray-200 text-gray-400' : q.current >= q.target ? 'bg-pink-500 text-white shadow-md' : 'bg-white/40 text-gray-400'}`}
                  >
                    {q.claimed ? 'CLAIMED' : 'CLAIM'}
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'skins' && (
            <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={hatchEgg}
                  disabled={hatching || starDrops < 2000}
                  className="col-span-2 bg-gradient-to-r from-purple-400 to-pink-400 text-white p-4 rounded-2xl font-bold shadow-lg flex items-center justify-center gap-3 mb-2 disabled:opacity-50"
                >
                  <Egg /> Hatch Egg (2000 ✨)
                </button>
                {SKINS.map(s => {
                  const isUnlocked = unlockedSkins.includes(s.id);
                  const isActive = activeSkinId === s.id;
                  return (
                    <button 
                      key={s.id}
                      onClick={() => isUnlocked && setActiveSkinId(s.id)}
                      className={`glass rounded-2xl p-3 flex flex-col items-center gap-1 transition-all ${isActive ? 'ring-2 ring-pink-500' : ''} ${!isUnlocked ? 'opacity-40 grayscale' : 'hover:bg-white/60'}`}
                    >
                      <span className="text-3xl">{s.emoji}</span>
                      <div className="text-[10px] font-bold uppercase">{s.name}</div>
                      <div className={`text-[8px] font-bold px-2 py-0.5 rounded-full text-white ${s.rarity === 'Mythic' ? 'bg-yellow-500' : s.rarity === 'Epic' ? 'bg-purple-500' : s.rarity === 'Rare' ? 'bg-blue-500' : 'bg-gray-400'}`}>
                        {s.rarity}
                      </div>
                      <div className="text-[8px] text-gray-500">x{s.multiplier} Power</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {/* Offline Earnings Modal */}
        {offlineEarnings !== null && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.8, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="glass rounded-[40px] p-8 w-full max-w-sm text-center flex flex-col items-center gap-4"
            >
              <div className="text-6xl">🏡</div>
              <h2 className="text-2xl font-bold text-pink-500">Welcome Back!</h2>
              <p className="text-gray-600">Your pets missed you! They collected some star drops while you were away.</p>
              <div className="text-4xl font-bold text-glow text-pink-500 my-2">
                +{offlineEarnings.toLocaleString()} ✨
              </div>
              <button 
                onClick={() => {
                  setStarDrops(prev => prev + offlineEarnings);
                  setOfflineEarnings(null);
                  audio.play('reward');
                }}
                className="w-full bg-pink-500 text-white py-4 rounded-full font-bold shadow-lg text-lg"
              >
                CLAIM ALL
              </button>
            </motion.div>
          </motion.div>
        )}

        {/* Spin Wheel Modal */}
        {showWheel && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <motion.div 
              initial={{ scale: 0.8, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="glass rounded-[40px] p-8 w-full max-w-sm text-center relative"
            >
              <button 
                onClick={() => !isSpinning && setShowWheel(false)}
                className="absolute top-6 right-6 text-gray-400 hover:text-gray-600"
              >
                <X size={24} />
              </button>
              
              <h2 className="text-2xl font-bold text-pink-500 mb-8">Daily Spin 🎡</h2>
              
              <div className="relative w-64 h-64 mx-auto mb-8">
                {/* Pointer */}
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-10 text-3xl">🔻</div>
                
                {/* Wheel */}
                <div 
                  className="w-full h-full rounded-full border-8 border-white shadow-xl overflow-hidden relative spin-wheel"
                  style={{ transform: `rotate(${wheelRotation}deg)` }}
                >
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-full h-full grid grid-cols-2 grid-rows-2">
                      <div className="bg-pink-300 flex items-center justify-center text-white font-bold text-xl">10 ✨</div>
                      <div className="bg-blue-300 flex items-center justify-center text-white font-bold text-xl">100 ✨</div>
                      <div className="bg-purple-300 flex items-center justify-center text-white font-bold text-xl">2X 🔥</div>
                      <div className="bg-yellow-300 flex items-center justify-center text-white font-bold text-xl">1K ✨</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <button 
                  disabled={isSpinning || (Date.now() - lastSpinTime < 5 * 60 * 1000)}
                  onClick={spinWheel}
                  className="w-full bg-pink-500 text-white py-4 rounded-full font-bold shadow-lg text-lg disabled:opacity-50"
                >
                  {isSpinning ? 'SPINNING...' : 'SPIN NOW!'}
                </button>
                {Date.now() - lastSpinTime < 5 * 60 * 1000 && (
                  <div className="flex items-center justify-center gap-2 text-gray-500 text-sm font-bold">
                    <Clock size={16} /> Next spin in: {getSpinCooldown()}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Save Indicator */}
      <div className="fixed bottom-2 right-4 text-[8px] text-white/40 uppercase tracking-widest">
        Auto-saving...
      </div>
    </div>
  );
}
