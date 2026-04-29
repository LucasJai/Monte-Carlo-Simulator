/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import annotationPlugin from 'chartjs-plugin-annotation';
import { Line, Bar } from 'react-chartjs-2';
import { 
  TrendingUp, 
  TrendingDown,
  AlertTriangle, 
  Target, 
  Percent, 
  DollarSign, 
  RefreshCw, 
  Search,
  Download,
  BarChart3, 
  Activity,
  Info,
  ChevronDown,
  ChevronUp,
  Settings,
  History,
  Clock,
  Trash2,
  ShieldAlert,
  Zap,
  BookOpen,
  ArrowUpRight,
  Layers,
  X,
  Play
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  annotationPlugin
);

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface SimulationResult {
  paths: number[][];
  finalBalances: number[];
  maxDrawdowns: number[];
  ruinedCount: number;
  targetHitCount: number;
  tradesToTarget: number[];
  isRuined: boolean[];
  isTargetHit: boolean[];
  ruinIndices: (number | null)[];
  targetIndices: (number | null)[];
  maxWinStreaks: number[];
  maxLossStreaks: number[];
  maxWinStreakGains: number[];
  maxLossStreakDrawdowns: number[];
  isCircuitBreakerHit: boolean[];
  circuitBreakerIndices: (number | null)[];
  circuitBreakerCount: number;
}

interface HistoryItem {
  id: string;
  timestamp: number;
  params: {
    startingBalance: number;
    targetBalance: number;
    winRate: number;
    riskReward: number;
    riskPerTrade: number;
    numTrades: number;
    numSimulations: number;
    sizingMode: 'fractional' | 'fixed';
    fixedRiskAmount: number;
    enableExponential: boolean;
    winStreakThreshold: number;
    riskMultiplier: number;
    maxMultiplier: number;
    blackSwanProb: number;
    blackSwanImpact: number;
    slippage: number;
    defensiveThreshold: number;
    defensiveMultiplier: number;
    enableDefensive: boolean;
    enableCircuitBreaker: boolean;
    circuitBreakerValue: number;
    circuitBreakerType: 'percentage' | 'fixed';
  };
  stats: {
    probTarget: number;
    probRuin: number;
    mean: number;
    median: number;
    best: number;
    worstNonRuined: number;
    avgMaxDD: number;
    avgTradesToTarget: number;
    streakPercentiles: {
      winP10: number;
      winP25: number;
      winP50: number;
      winP75: number;
      winP90: number;
      lossP10: number;
      lossP25: number;
      lossP50: number;
      lossP75: number;
      lossP90: number;
      winGainP90: number;
      lossDDP90: number;
    };
  };
  finalBalances: number[];
  paths: number[][];
}

// --- Chart.js Plugins ---
const crosshairPlugin = {
  id: 'crosshair',
  afterDraw: (chart: any) => {
    if (chart.tooltip?._active?.length) {
      const { x } = chart.tooltip._active[0].element;
      const { yAxisID } = chart.tooltip._active[0].element.$context.dataset;
      const { top, bottom } = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
    }
  },
};

export default function App() {
  // --- Parameters ---
  const [startingBalance, setStartingBalance] = useState(50000);
  const [targetBalance, setTargetBalance] = useState(60000);
  const [winRate, setWinRate] = useState(40);
  const [riskReward, setRiskReward] = useState(2.5);
  const [riskPerTrade, setRiskPerTrade] = useState(0.5);
  const [numTrades, setNumTrades] = useState(100);
  const [numSimulations, setNumSimulations] = useState(1000);
  const [sizingMode, setSizingMode] = useState<'fractional' | 'fixed'>('fractional');
  const [fixedRiskAmount, setFixedRiskAmount] = useState(250); // Default 0.5% of 50k

  // --- Exponential Betting ---
  const [enableExponential, setEnableExponential] = useState(false);
  const [winStreakThreshold, setWinStreakThreshold] = useState(2);
  const [riskMultiplier, setRiskMultiplier] = useState(1.5);
  const [maxMultiplier, setMaxMultiplier] = useState(10);

  // --- Advanced Risk & Black Swan ---
  const [enableBlackSwan, setEnableBlackSwan] = useState(false);
  const [enableSlippage, setEnableSlippage] = useState(false);
  const [blackSwanProb, setBlackSwanProb] = useState(0.5); // 0.5% chance
  const [blackSwanImpact, setBlackSwanImpact] = useState(25); // 25% account loss
  const [slippage, setSlippage] = useState(0.2); // 0.2% extra loss on stop
  const [defensiveThreshold, setDefensiveThreshold] = useState(3); // 3 losses in a row
  const [defensiveMultiplier, setDefensiveMultiplier] = useState(0.5); // Cut risk by 50%
  const [enableDefensive, setEnableDefensive] = useState(false);

  const [enableCircuitBreaker, setEnableCircuitBreaker] = useState(false);
  const [circuitBreakerValue, setCircuitBreakerValue] = useState(10); // 10% or $10,000
  const [circuitBreakerType, setCircuitBreakerType] = useState<'percentage' | 'fixed'>('percentage');

  // --- Strategy Optimizer ---
  const [showOptimizer, setShowOptimizer] = useState(false);
  const [showEducation, setShowEducation] = useState(false);
  const [comparisonMode, setComparisonMode] = useState(false);
  const [baselineResults, setBaselineResults] = useState<SimulationResult | null>(null);
  const [baselineStats, setBaselineStats] = useState<any>(null);
  const [baselineName, setBaselineName] = useState("Strategy A");
  const [optimizerResults, setOptimizerResults] = useState<{x: number, y: number, prob: number, xVal: number, yVal: number}[][] | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizerXAxis, setOptimizerXAxis] = useState<'wr' | 'rr' | 'risk'>('wr');
  const [optimizerYAxis, setOptimizerYAxis] = useState<'wr' | 'rr' | 'risk'>('rr');

  // --- UI State ---
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SimulationResult | null>(null);
  const [isSettingsExpanded, setIsSettingsExpanded] = useState(true);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [expandedAdvanced, setExpandedAdvanced] = useState<'betting' | 'risk' | 'tooltip' | null>(null);
  const [pathFilter, setPathFilter] = useState<string>('all');

  const applyLearningScenario = (type: 'ruin' | 'edge' | 'swing' | 'safe') => {
    setIsSettingsExpanded(true);
    setExpandedAdvanced(null);
    
    switch(type) {
      case 'ruin':
        setStartingBalance(10000);
        setTargetBalance(50000);
        setWinRate(55);
        setRiskReward(1.5);
        setRiskPerTrade(10);
        setSizingMode('fractional');
        setNumTrades(100);
        setEnableExponential(false);
        setEnableCircuitBreaker(false);
        setEnableBlackSwan(false);
        break;
      case 'edge':
        setStartingBalance(10000);
        setTargetBalance(50000);
        setWinRate(35);
        setRiskReward(3);
        setRiskPerTrade(2);
        setSizingMode('fractional');
        setNumTrades(100);
        setEnableExponential(false);
        break;
      case 'swing':
        setStartingBalance(10000);
        setTargetBalance(100000);
        setWinRate(60);
        setRiskReward(1.2);
        setRiskPerTrade(2);
        setNumTrades(200);
        setEnableExponential(true);
        setWinStreakThreshold(3);
        setRiskMultiplier(1.5);
        setMaxMultiplier(5);
        break;
      case 'safe':
        setStartingBalance(10000);
        setTargetBalance(50000);
        setWinRate(50);
        setRiskReward(2);
        setRiskPerTrade(1);
        setNumTrades(100);
        setEnableCircuitBreaker(true);
        setCircuitBreakerValue(15);
        setCircuitBreakerType('percentage');
        setEnableBlackSwan(true);
        setBlackSwanProb(0.5);
        setBlackSwanImpact(20);
        break;
    }
  };

  const exportToCSV = useCallback(() => {
    if (!results) return;

    const headers = [
      'Path ID',
      'Final Balance',
      'Max Drawdown (%)',
      'Status',
      'Trades to Target',
      'Max Win Streak',
      'Max Win Streak Gain ($)',
      'Max Loss Streak',
      'Max Loss Streak Drawdown (%)'
    ];

    const rows = results.finalBalances.map((balance, i) => {
      const status = results.isRuined[i] ? 'Ruined' : 
                    (results.isTargetHit[i] ? 'Target Hit' : 
                    (results.isCircuitBreakerHit[i] ? 'Breaker Hit' : 'Active'));
      return [
        i + 1,
        balance.toFixed(2),
        results.maxDrawdowns[i].toFixed(2),
        status,
        results.targetIndices[i] || 'N/A',
        results.maxWinStreaks[i],
        results.maxWinStreakGains[i].toFixed(2),
        results.maxLossStreaks[i],
        results.maxLossStreakDrawdowns[i].toFixed(2)
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.join(',')),
      '',
      '--- SUMMARY STATISTICS ---',
      `Mean Final Balance,${stats?.mean.toFixed(2)}`,
      `Median Final Balance,${stats?.median.toFixed(2)}`,
      `Prob. Reach Target (%),${stats?.probTarget.toFixed(2)}`,
      `Prob. of Ruin (%),${stats?.probRuin.toFixed(2)}`,
      `Circuit Breaker Prob (%),${stats?.probCircuitBreaker.toFixed(2)}`,
      `Avg Max Drawdown (%),${stats?.avgMaxDD.toFixed(2)}`,
      `Avg Trades to Target,${stats?.avgTradesToTarget.toFixed(2)}`,
      '',
      '--- STREAK ANALYSIS (AVG MAX) ---',
      `Avg Max Win Streak (trades),${stats?.avgMaxWinStreak.toFixed(2)}`,
      `Avg Max Win Streak Gain ($),${stats?.avgMaxWinStreakGain.toFixed(2)}`,
      `Avg Max Loss Streak (trades),${stats?.avgMaxLossStreak.toFixed(2)}`,
      `Avg Max Loss Streak DD (%),${stats?.avgMaxLossStreakDD.toFixed(2)}`,
      '',
      '--- STREAK PERCENTILES ---',
      `Win Streak (90th%),${stats?.streakPercentiles.winP90}`,
      `Win Streak (50th%),${stats?.streakPercentiles.winP50}`,
      `Loss Streak (90th%),${stats?.streakPercentiles.lossP90}`,
      `Loss Streak (50th%),${stats?.streakPercentiles.lossP50}`,
      `Max Win Gain (90th%),${stats?.streakPercentiles.winGainP90.toFixed(2)}`,
      `Max Loss DD (90th%),${stats?.streakPercentiles.lossDDP90.toFixed(2)}`
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `simulation_results_${new Date().getTime()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [results]);

  // --- Tooltip Configuration ---
  const [tooltipConfig, setTooltipConfig] = useState({
    enabled: true,
    showMedian: true,
    showMean: false,
    showProbProfit: true,
    showProbRuin: true,
    showProbTarget: true,
    showStdDev: false,
    showP95: false,
    showP75: true,
    showP25: true,
    showP5: false,
    showBaselineDelta: true,
    showCurrentPath: true,
  });

  // --- Kelly Criterion ---
  const kellyFraction = useMemo(() => {
    const p = winRate / 100;
    const b = riskReward;
    const q = 1 - p;
    // Kelly % = (p * b - q) / b
    return Math.max(0, (p * b - q) / b) * 100;
  }, [winRate, riskReward]);

  // --- Simulation Logic ---
  const runSimulation = useCallback(() => {
    setIsLoading(true);
    setPathFilter('all');
    
    // Use setTimeout to allow the UI to show the loading spinner
    setTimeout(() => {
      const paths: number[][] = [];
      const finalBalances: number[] = [];
      const maxDrawdowns: number[] = [];
      const tradesToTarget: number[] = [];
      const isRuined: boolean[] = [];
      const isTargetHit: boolean[] = [];
      const ruinIndices: (number | null)[] = [];
      const targetIndices: (number | null)[] = [];
      const maxWinStreaks: number[] = [];
      const maxLossStreaks: number[] = [];
      const maxWinStreakGains: number[] = [];
      const maxLossStreakDrawdowns: number[] = [];
      const isCircuitBreakerHit: boolean[] = [];
      const circuitBreakerIndices: (number | null)[] = [];
      let ruinedCount = 0;
      let targetHitCount = 0;
      let circuitBreakerCount = 0;

      for (let s = 0; s < numSimulations; s++) {
        let currentBalance = startingBalance;
        const path = [currentBalance];
        let peak = currentBalance;
        let maxDD = 0;
        let ruined = false;
        let targetHit = false;
        let ruinIdx: number | null = null;
        let targetIdx: number | null = null;
        let tradesTaken = 0;
        let currentWinStreak = 0;
        let currentLossStreak = 0;
        
        let maxWinStreak = 0;
        let maxLossStreak = 0;
        let maxWinStreakGain = 0;
        let maxLossStreakDD = 0;
        
        let winStreakStartBalance = startingBalance;
        let lossStreakStartBalance = startingBalance;

        let circuitBreakerHit = false;
        let cbIdx: number | null = null;

        let isDefensive = false;
        let defensiveTriggerBalance = startingBalance;

        for (let t = 0; t < numTrades; t++) {
          const balanceBeforeTrade = currentBalance;
          if (currentBalance <= 0) {
            ruined = true;
            ruinIdx = t;
            break;
          }

          let multiplier = 1;

          // Defensive Sizing Logic
          if (enableDefensive) {
            if (!isDefensive && currentLossStreak >= defensiveThreshold) {
              isDefensive = true;
              defensiveTriggerBalance = currentBalance;
            }
            
            if (isDefensive) {
              // Exit defensive mode if balance recovers to trigger level
              if (currentBalance >= defensiveTriggerBalance) {
                isDefensive = false;
              } else {
                multiplier *= defensiveMultiplier;
              }
            }
          }

          // Exponential Betting (only if not in defensive mode)
          if (enableExponential && !isDefensive && currentWinStreak >= winStreakThreshold) {
            const exponent = currentWinStreak - winStreakThreshold + 1;
            multiplier *= Math.min(maxMultiplier, Math.pow(riskMultiplier, exponent));
          }

          const baseRiskAmount = sizingMode === 'fractional' 
            ? currentBalance * (riskPerTrade / 100)
            : fixedRiskAmount;
          
          const riskAmount = baseRiskAmount * multiplier;

          // Black Swan Check
          if (enableBlackSwan && Math.random() < (blackSwanProb / 100)) {
            if (currentLossStreak === 0) lossStreakStartBalance = balanceBeforeTrade;
            const swanLoss = currentBalance * (blackSwanImpact / 100);
            currentBalance -= swanLoss;
            currentWinStreak = 0;
            currentLossStreak++; 
            
            if (currentLossStreak > maxLossStreak) {
              maxLossStreak = currentLossStreak;
              maxLossStreakDD = lossStreakStartBalance > 0 ? (lossStreakStartBalance - currentBalance) / lossStreakStartBalance : 1;
            }
          } else {
            // Normal Trade
            const isWin = Math.random() < (winRate / 100);
            
            if (isWin) {
              if (currentWinStreak === 0) winStreakStartBalance = balanceBeforeTrade;
              currentBalance += riskAmount * riskReward;
              currentWinStreak++;
              currentLossStreak = 0;
              
              if (currentWinStreak > maxWinStreak) {
                maxWinStreak = currentWinStreak;
                maxWinStreakGain = currentBalance - winStreakStartBalance;
              }
            } else {
              if (currentLossStreak === 0) lossStreakStartBalance = balanceBeforeTrade;
              // Apply Slippage to the loss
              const slippageAmount = enableSlippage ? riskAmount * (slippage / 100) : 0;
              currentBalance -= (riskAmount + slippageAmount);
              currentWinStreak = 0;
              currentLossStreak++;
              
              if (currentLossStreak > maxLossStreak) {
                maxLossStreak = currentLossStreak;
                maxLossStreakDD = lossStreakStartBalance > 0 ? (lossStreakStartBalance - currentBalance) / lossStreakStartBalance : 1;
              }
            }
          }

          // Floor at 0
          if (currentBalance < 0) currentBalance = 0;
          
          path.push(currentBalance);
          tradesTaken++;

          // Track peak for drawdown
          if (currentBalance > peak) peak = currentBalance;
          const currentDD = peak > 0 ? (peak - currentBalance) / peak : 1;
          if (currentDD > maxDD) maxDD = currentDD;

          // Strategy Circuit Breaker Check
          if (enableCircuitBreaker) {
            const currentDrop = peak - currentBalance;
            const threshold = circuitBreakerType === 'percentage' 
              ? peak * (circuitBreakerValue / 100)
              : circuitBreakerValue;
              
            if (currentDrop >= threshold) {
              circuitBreakerHit = true;
              cbIdx = tradesTaken;
              break; 
            }
          }

          // Track target hit
          if (!targetHit && currentBalance >= targetBalance) {
            targetHit = true;
            targetHitCount++;
            targetIdx = tradesTaken;
            tradesToTarget.push(tradesTaken);
          }

          if (currentBalance <= 0) {
            ruined = true;
            ruinIdx = tradesTaken;
            break;
          }
        }

        if (ruined) ruinedCount++;
        if (circuitBreakerHit) circuitBreakerCount++;
        
        paths.push(path);
        finalBalances.push(currentBalance);
        maxDrawdowns.push(maxDD * 100);
        isRuined.push(ruined);
        isTargetHit.push(targetHit);
        isCircuitBreakerHit.push(circuitBreakerHit);
        ruinIndices.push(ruinIdx);
        targetIndices.push(targetIdx);
        circuitBreakerIndices.push(cbIdx);
        maxWinStreaks.push(maxWinStreak);
        maxLossStreaks.push(maxLossStreak);
        maxWinStreakGains.push(maxWinStreakGain);
        maxLossStreakDrawdowns.push(maxLossStreakDD * 100);
      }

      setResults({
        paths,
        finalBalances,
        maxDrawdowns,
        ruinedCount,
        targetHitCount,
        tradesToTarget,
        isRuined,
        isTargetHit,
        ruinIndices,
        targetIndices,
        maxWinStreaks,
        maxLossStreaks,
        maxWinStreakGains,
        maxLossStreakDrawdowns,
        isCircuitBreakerHit,
        circuitBreakerIndices,
        circuitBreakerCount,
      });

      // Update History
      const sortedBalances = [...finalBalances].sort((a, b) => a - b);
      const sum = finalBalances.reduce((a, b) => a + b, 0);
      const mean = sum / numSimulations;
      const median = sortedBalances[Math.floor(numSimulations / 2)];
      const best = sortedBalances[numSimulations - 1];
      const nonRuinedBalances = finalBalances.filter(b => b > 0);
      const worstNonRuined = nonRuinedBalances.length > 0 ? Math.min(...nonRuinedBalances) : 0;
      const avgMaxDD = maxDrawdowns.reduce((a, b) => a + b, 0) / numSimulations;
      const avgTradesToTarget = tradesToTarget.length > 0 
        ? tradesToTarget.reduce((a, b) => a + b, 0) / tradesToTarget.length 
        : 0;

      const newHistoryItem: HistoryItem = {
        id: crypto.randomUUID(),
        timestamp: Date.now(),
        params: {
          startingBalance,
          targetBalance,
          winRate,
          riskReward,
          riskPerTrade,
          numTrades,
          numSimulations,
          sizingMode,
          fixedRiskAmount,
          enableExponential,
          winStreakThreshold,
          riskMultiplier,
          maxMultiplier,
          blackSwanProb,
          blackSwanImpact,
          slippage,
          defensiveThreshold,
          defensiveMultiplier,
          enableDefensive,
          enableCircuitBreaker,
          circuitBreakerValue,
          circuitBreakerType
        },
        stats: {
          probTarget: (targetHitCount / numSimulations) * 100,
          probRuin: (ruinedCount / numSimulations) * 100,
          mean,
          median,
          best,
          worstNonRuined,
          avgMaxDD,
          avgTradesToTarget,
          streakPercentiles: {
            winP10: [...maxWinStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.1)],
            winP25: [...maxWinStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.25)],
            winP50: [...maxWinStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.5)],
            winP75: [...maxWinStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.75)],
            winP90: [...maxWinStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.9)],
            lossP10: [...maxLossStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.1)],
            lossP25: [...maxLossStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.25)],
            lossP50: [...maxLossStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.5)],
            lossP75: [...maxLossStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.75)],
            lossP90: [...maxLossStreaks].sort((a, b) => a - b)[Math.floor(numSimulations * 0.9)],
            winGainP90: [...maxWinStreakGains].sort((a, b) => a - b)[Math.floor(numSimulations * 0.9)],
            lossDDP90: [...maxLossStreakDrawdowns].sort((a, b) => a - b)[Math.floor(numSimulations * 0.9)],
          }
        },
        finalBalances,
        paths
      };

      setHistory(prev => [newHistoryItem, ...prev].slice(0, 10));
      setIsLoading(false);
      setIsSettingsExpanded(false);
    }, 100);
  }, [startingBalance, targetBalance, winRate, riskReward, riskPerTrade, numTrades, numSimulations, sizingMode, fixedRiskAmount, enableExponential, winStreakThreshold, riskMultiplier, maxMultiplier, blackSwanProb, blackSwanImpact, slippage, defensiveThreshold, defensiveMultiplier, enableDefensive, enableCircuitBreaker, circuitBreakerValue, circuitBreakerType]);

  const runOptimizer = useCallback(() => {
    setIsOptimizing(true);
    
    setTimeout(() => {
      const steps = {
        wr: [30, 35, 40, 45, 50, 55, 60, 65, 70],
        rr: [1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0],
        risk: sizingMode === 'fractional' 
          ? [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0]
          : [fixedRiskAmount * 0.5, fixedRiskAmount, fixedRiskAmount * 1.5, fixedRiskAmount * 2, fixedRiskAmount * 3, fixedRiskAmount * 4, fixedRiskAmount * 5]
      };

      const xSteps = steps[optimizerXAxis];
      const ySteps = steps[optimizerYAxis];
      
      const grid: {x: number, y: number, prob: number, xVal: number, yVal: number}[][] = [];

      for (const yVal of ySteps) {
        const row: {x: number, y: number, prob: number, xVal: number, yVal: number}[] = [];
        for (const xVal of xSteps) {
          let targetHitCount = 0;
          const miniSims = 200; 
          
          // Determine local params based on axes
          const localWR = optimizerXAxis === 'wr' ? xVal : (optimizerYAxis === 'wr' ? yVal : winRate);
          const localRR = optimizerXAxis === 'rr' ? xVal : (optimizerYAxis === 'rr' ? yVal : riskReward);
          const localRisk = optimizerXAxis === 'risk' ? xVal : (optimizerYAxis === 'risk' ? yVal : (sizingMode === 'fractional' ? riskPerTrade : fixedRiskAmount));

          for (let s = 0; s < miniSims; s++) {
            let bal = startingBalance;
            let currentWinStreak = 0;
            let currentLossStreak = 0;
            let isDefensive = false;
            let defensiveTriggerBalance = startingBalance;
            let peak = startingBalance;
            let hit = false;

            for (let t = 0; t < numTrades; t++) {
              if (bal <= 0) break;
              if (bal >= targetBalance) {
                hit = true;
                break;
              }

              let mult = 1;
              if (enableDefensive) {
                if (!isDefensive && currentLossStreak >= defensiveThreshold) {
                  isDefensive = true;
                  defensiveTriggerBalance = bal;
                }
                if (isDefensive) {
                  if (bal >= defensiveTriggerBalance) isDefensive = false;
                  else mult *= defensiveMultiplier;
                }
              }

              if (enableExponential && !isDefensive && currentWinStreak >= winStreakThreshold) {
                const exp = currentWinStreak - winStreakThreshold + 1;
                mult *= Math.min(maxMultiplier, Math.pow(riskMultiplier, exp));
              }

              const baseRisk = sizingMode === 'fractional' ? bal * (localRisk / 100) : localRisk;
              const finalRisk = baseRisk * mult;

              if (Math.random() < (blackSwanProb / 100)) {
                bal -= bal * (blackSwanImpact / 100);
                currentWinStreak = 0;
                currentLossStreak++;
              } else {
                if (Math.random() < (localWR / 100)) {
                  bal += finalRisk * localRR;
                  currentWinStreak++;
                  currentLossStreak = 0;
                } else {
                  bal -= (finalRisk + (finalRisk * (slippage / 100)));
                  currentWinStreak = 0;
                  currentLossStreak++;
                }
              }

              if (bal > peak) peak = bal;
              
              if (enableCircuitBreaker) {
                const threshold = circuitBreakerType === 'percentage' 
                  ? peak * (circuitBreakerValue / 100)
                  : circuitBreakerValue;
                if (peak - bal >= threshold) break;
              }
            }
            if (hit) targetHitCount++;
          }
          row.push({ x: xVal, y: yVal, prob: (targetHitCount / miniSims) * 100, xVal, yVal });
        }
        grid.push(row);
      }
      setOptimizerResults(grid as any);
      setIsOptimizing(false);
      setShowOptimizer(true);
    }, 100);
  }, [startingBalance, targetBalance, winRate, riskReward, riskPerTrade, numTrades, sizingMode, fixedRiskAmount, enableExponential, winStreakThreshold, riskMultiplier, maxMultiplier, blackSwanProb, blackSwanImpact, slippage, defensiveThreshold, defensiveMultiplier, enableDefensive, optimizerXAxis, optimizerYAxis, enableCircuitBreaker, circuitBreakerValue, circuitBreakerType]);

  // --- Statistics Calculations ---
  const stats = useMemo(() => {
    if (!results) return null;

    const sortedBalances = [...results.finalBalances].sort((a, b) => a - b);
    const sum = results.finalBalances.reduce((a, b) => a + b, 0);
    const mean = sum / numSimulations;
    const median = sortedBalances[Math.floor(numSimulations / 2)];
    const best = sortedBalances[numSimulations - 1];
    
    const nonRuinedBalances = results.finalBalances.filter(b => b > 0);
    const worstNonRuined = nonRuinedBalances.length > 0 ? Math.min(...nonRuinedBalances) : 0;
    
    const avgMaxDD = results.maxDrawdowns.reduce((a, b) => a + b, 0) / numSimulations;
    const avgTradesToTarget = results.tradesToTarget.length > 0 
      ? results.tradesToTarget.reduce((a, b) => a + b, 0) / results.tradesToTarget.length 
      : 0;

    const avgMaxWinStreak = results.maxWinStreaks.reduce((a, b) => a + b, 0) / numSimulations;
    const avgMaxLossStreak = results.maxLossStreaks.reduce((a, b) => a + b, 0) / numSimulations;
    const avgMaxWinStreakGain = results.maxWinStreakGains.reduce((a, b) => a + b, 0) / numSimulations;
    const avgMaxLossStreakDD = results.maxLossStreakDrawdowns.reduce((a, b) => a + b, 0) / numSimulations;

    const sortedWinStreaks = [...results.maxWinStreaks].sort((a, b) => a - b);
    const sortedLossStreaks = [...results.maxLossStreaks].sort((a, b) => a - b);
    const sortedWinGains = [...results.maxWinStreakGains].sort((a, b) => a - b);
    const sortedLossDDs = [...results.maxLossStreakDrawdowns].sort((a, b) => a - b);

    const streakPercentiles = {
      winP10: sortedWinStreaks[Math.floor(numSimulations * 0.1)],
      winP25: sortedWinStreaks[Math.floor(numSimulations * 0.25)],
      winP50: sortedWinStreaks[Math.floor(numSimulations * 0.5)],
      winP75: sortedWinStreaks[Math.floor(numSimulations * 0.75)],
      winP90: sortedWinStreaks[Math.floor(numSimulations * 0.9)],
      lossP10: sortedLossStreaks[Math.floor(numSimulations * 0.1)],
      lossP25: sortedLossStreaks[Math.floor(numSimulations * 0.25)],
      lossP50: sortedLossStreaks[Math.floor(numSimulations * 0.5)],
      lossP75: sortedLossStreaks[Math.floor(numSimulations * 0.75)],
      lossP90: sortedLossStreaks[Math.floor(numSimulations * 0.9)],
      winGainP90: sortedWinGains[Math.floor(numSimulations * 0.9)],
      lossDDP90: sortedLossDDs[Math.floor(numSimulations * 0.9)],
    };

    const percentiles = {
      p10: sortedBalances[Math.floor(numSimulations * 0.1)],
      p25: sortedBalances[Math.floor(numSimulations * 0.25)],
      p50: median,
      p75: sortedBalances[Math.floor(numSimulations * 0.75)],
      p90: sortedBalances[Math.floor(numSimulations * 0.9)],
    };

    return {
      probTarget: (results.targetHitCount / numSimulations) * 100,
      probRuin: (results.ruinedCount / numSimulations) * 100,
      probCircuitBreaker: (results.circuitBreakerCount / numSimulations) * 100,
      mean,
      median,
      best,
      worstNonRuined,
      avgMaxDD,
      avgTradesToTarget,
      avgMaxWinStreak,
      avgMaxLossStreak,
      avgMaxWinStreakGain,
      avgMaxLossStreakDD,
      percentiles,
      streakPercentiles
    };
  }, [results, numSimulations]);

  const setAsBaseline = useCallback(() => {
    if (!results || !stats) return;
    setBaselineResults(results);
    setBaselineStats(stats);
    setComparisonMode(true);
  }, [results, stats]);

  const clearComparison = useCallback(() => {
    setComparisonMode(false);
    setBaselineResults(null);
    setBaselineStats(null);
  }, []);

  // --- Chart Data ---
  const equityChartData = useMemo(() => {
    if (!results) return null;

    const labels = Array.from({ length: numTrades + 1 }, (_, i) => i);
    const datasets: any[] = [];

    // Filter paths based on selection
    let filteredIndices = Array.from({ length: results.paths.length }, (_, i) => i);

    if (pathFilter === 'above-median') {
      const median = stats?.median || 0;
      filteredIndices = filteredIndices.filter(i => results.finalBalances[i] >= median);
    } else if (pathFilter === 'below-median') {
      const median = stats?.median || 0;
      filteredIndices = filteredIndices.filter(i => results.finalBalances[i] < median);
    } else if (pathFilter === 'top-10') {
      const sorted = [...filteredIndices].sort((a, b) => results.finalBalances[b] - results.finalBalances[a]);
      filteredIndices = sorted.slice(0, Math.ceil(results.paths.length * 0.1));
    } else if (pathFilter === 'bottom-10') {
      const sorted = [...filteredIndices].sort((a, b) => results.finalBalances[a] - results.finalBalances[b]);
      filteredIndices = sorted.slice(0, Math.ceil(results.paths.length * 0.1));
    } else if (pathFilter === 'target-hit') {
      filteredIndices = filteredIndices.filter(i => results.isTargetHit[i]);
    } else if (pathFilter === 'ruined') {
      filteredIndices = filteredIndices.filter(i => results.isRuined[i]);
    } else if (pathFilter.startsWith('path-')) {
      const id = parseInt(pathFilter.split('-')[1]);
      if (!isNaN(id) && id > 0 && id <= results.paths.length) {
        filteredIndices = [id - 1];
      }
    }

    // Current Strategy Runs
    // To keep performance high, we only plot a subset of paths if numSimulations is very high
    const displayIndices = filteredIndices.slice(0, comparisonMode ? 50 : 200); 

    displayIndices.forEach((idx) => {
      const path = results.paths[idx];
      datasets.push({
        label: idx === 0 ? 'Current Strategy' : `Run ${idx + 1}`,
        data: path,
        borderColor: results.isTargetHit[idx] 
          ? 'rgba(34, 197, 94, 0.2)' 
          : results.isRuined[idx] 
            ? 'rgba(239, 68, 68, 0.2)' 
            : 'rgba(156, 163, 175, 0.1)',
        borderWidth: 1,
        pointRadius: 0,
        fill: false,
        tension: 0.1,
        hidden: idx > 0 && comparisonMode, // Hide extra runs if comparing to keep it clean
      });
    });

    // Baseline Strategy (Average)
    if (comparisonMode && baselineResults) {
      const avgBaseline = labels.map((_, t) => {
        const vals = baselineResults.paths.map(p => p[t] || 0);
        return vals.reduce((a, b) => a + b, 0) / vals.length;
      });

      datasets.push({
        label: `${baselineName} (Avg)`,
        data: avgBaseline,
        borderColor: '#3b82f6',
        borderWidth: 3,
        pointRadius: 0,
        tension: 0.1,
        fill: false,
        borderDash: [5, 5],
        zIndex: 10
      });
    }

    return { labels, datasets };
  }, [results, numTrades, comparisonMode, baselineResults, baselineName, pathFilter, stats]);

  const summaryStats = useMemo(() => {
    if (!results) return null;
    const numSteps = numTrades + 1;
    const stats = [];
    
    // Pre-calculate baseline average if needed
    let baselineAvg: number[] | null = null;
    if (comparisonMode && baselineResults) {
      baselineAvg = Array.from({ length: numSteps }, (_, t) => {
        const vals = baselineResults.paths.map(p => p[t] !== undefined ? p[t] : 0);
        return vals.reduce((a, b) => a + b, 0) / vals.length;
      });
    }

    for (let t = 0; t < numSteps; t++) {
      const values = results.paths.map(p => p[t] !== undefined ? p[t] : 0);
      values.sort((a, b) => a - b);
      
      const median = values[Math.floor(values.length / 2)];
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const p95 = values[Math.floor(values.length * 0.95)];
      const p75 = values[Math.floor(values.length * 0.75)];
      const p25 = values[Math.floor(values.length * 0.25)];
      const p5 = values[Math.floor(values.length * 0.05)];
      
      const probProfit = values.filter(v => v > startingBalance).length / values.length * 100;
      
      const variance = values.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / values.length;
      const stdDev = Math.sqrt(variance);

      // Cumulative ruin/target hit up to trade t
      const ruinedAtOrBefore = results.ruinIndices.filter(idx => idx !== null && idx <= t).length;
      const probRuin = (ruinedAtOrBefore / results.paths.length) * 100;

      const targetHitAtOrBefore = results.targetIndices.filter(idx => idx !== null && idx <= t).length;
      const probTarget = (targetHitAtOrBefore / results.paths.length) * 100;

      const baselineVal = baselineAvg ? baselineAvg[t] : null;

      stats.push({
        median, mean, p95, p75, p25, p5, probProfit, probRuin, probTarget, stdDev, baselineVal
      });
    }
    return stats;
  }, [results, numTrades, startingBalance, targetBalance, comparisonMode, baselineResults]);

  const histogramData = useMemo(() => {
    if (!results) return null;

    const bins = 40;
    const max = Math.max(...results.finalBalances);
    const min = Math.min(...results.finalBalances);
    const binSize = (max - min) / bins;
    const counts = new Array(bins).fill(0);
    
    results.finalBalances.forEach(val => {
      const binIdx = Math.min(Math.floor((val - min) / binSize), bins - 1);
      counts[binIdx]++;
    });

    return {
      labels: Array.from({ length: bins }, (_, i) => (min + i * binSize).toLocaleString(undefined, { maximumFractionDigits: 0 })),
      datasets: [{
        label: 'Frequency',
        data: counts,
        backgroundColor: 'rgba(59, 130, 246, 0.6)',
        borderColor: 'rgba(59, 130, 246, 1)',
        borderWidth: 1,
      }]
    };
  }, [results]);

  const drawdownHistogramData = useMemo(() => {
    if (!results) return null;

    const bins = 20;
    const counts = new Array(bins).fill(0);
    
    results.maxDrawdowns.forEach(val => {
      const binIdx = Math.min(Math.floor(val / (100 / bins)), bins - 1);
      counts[binIdx]++;
    });

    return {
      labels: Array.from({ length: bins }, (_, i) => `${i * (100 / bins)}%`),
      datasets: [{
        label: 'Frequency',
        data: counts,
        backgroundColor: 'rgba(239, 68, 68, 0.6)',
        borderColor: 'rgba(239, 68, 68, 1)',
        borderWidth: 1,
      }]
    };
  }, [results]);

  // --- Table State ---
  const [sortConfig, setSortConfig] = useState<{ key: string, direction: 'asc' | 'desc' } | null>(null);

  const sortedPathData = useMemo(() => {
    if (!results) return [];
    
    const data = results.finalBalances.map((balance, i) => ({
      id: i + 1,
      finalBalance: balance,
      maxDrawdown: results.maxDrawdowns[i],
      status: results.isRuined[i] ? 'Ruined' : 
              results.isTargetHit[i] ? 'Target Hit' : 
              results.isCircuitBreakerHit[i] ? 'Breaker Hit' : 'Finished'
    }));

    if (sortConfig !== null) {
      data.sort((a, b) => {
        const aVal = a[sortConfig.key as keyof typeof a];
        const bVal = b[sortConfig.key as keyof typeof b];
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return data;
  }, [results, sortConfig]);

  const requestSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#37352F] font-sans selection:bg-[#2383E2]/20 pb-20">
      <div className="max-w-6xl mx-auto px-6 py-12 space-y-12">
        
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-1">
            <h1 className="text-4xl font-bold tracking-tight text-[#37352F] flex items-center gap-3">
              <Activity className="text-[#2383E2] size-9" strokeWidth={2.5} />
              Monte Carlo Learning Lab
            </h1>
            <p className="text-[#787774] text-lg">Master the mathematics of risk and probability through interactive simulation.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setShowEducation(!showEducation)}
              className={cn(
                "notion-button-secondary flex items-center gap-2",
                showEducation && "bg-[#F2F1EE] border-[#D3D1CB]"
              )}
            >
              <BookOpen className="size-4" />
              Guide
            </button>
            <button
              onClick={() => setIsSettingsExpanded(!isSettingsExpanded)}
              className="notion-button-secondary flex items-center gap-2"
            >
              <Settings className="size-4" />
              {isSettingsExpanded ? 'Settings' : 'Parameters'}
              {isSettingsExpanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
            <div className="h-8 w-px bg-[#EBEBEB] mx-2 hidden md:block" />
            <button
              onClick={runOptimizer}
              disabled={isOptimizing}
              className="notion-button-secondary border-blue-200 text-[#2383E2] hover:bg-blue-50 flex items-center gap-2"
            >
              {isOptimizing ? <RefreshCw className="animate-spin size-4" /> : <Zap className="size-4" />}
              Optimizer
            </button>
            <button
              onClick={runSimulation}
              disabled={isLoading}
              className="notion-button-primary flex items-center gap-2 shadow-sm"
            >
              {isLoading ? <RefreshCw className="animate-spin size-4" /> : <Play className="size-4 fill-current" />}
              Run Lab
            </button>
          </div>
        </header>

        {isSettingsExpanded && (
          <div className="space-y-8 animate-in fade-in slide-in-from-top-4 duration-500">
            {/* Learning Presets */}
            <div className="flex flex-col sm:flex-row items-center gap-6 p-4 border border-[#EBEBEB] rounded-lg">
              <div className="flex items-center gap-2 text-[#787774] font-medium text-xs uppercase tracking-wider whitespace-nowrap">
                <BookOpen className="size-4" />
                Scenarios
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'ruin', label: 'The Ruin Trap' },
                  { id: 'edge', label: 'Low WR Edge' },
                  { id: 'swing', label: 'Compounding Math' },
                  { id: 'safe', label: 'Safety Guards' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => applyLearningScenario(s.id as any)}
                    className="notion-button-secondary py-1 text-xs"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#787774] italic ml-auto hidden lg:block">
                Choose a scenario to explore statistical concepts.
              </p>
            </div>

            {/* Parameters Grid */}
            <div className="notion-card p-10">
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-10">
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <DollarSign className="size-3" /> Starting Balance
                  </label>
                  <input
                    type="number"
                    value={startingBalance}
                    onChange={(e) => setStartingBalance(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <Target className="size-3" /> Target Balance
                  </label>
                  <input
                    type="number"
                    value={targetBalance}
                    onChange={(e) => setTargetBalance(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <Percent className="size-3" /> Win Rate (%)
                  </label>
                  <input
                    type="number"
                    value={winRate}
                    onChange={(e) => setWinRate(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <BarChart3 className="size-3" /> Risk-to-Reward
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={riskReward}
                    onChange={(e) => setRiskReward(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <AlertTriangle className="size-3" /> Sizing Mode
                  </label>
                  <div className="flex bg-[#F8F5F2] p-1 rounded border border-[#E6E1DC]">
                    <button
                      onClick={() => setSizingMode('fractional')}
                      className={cn(
                        "flex-1 px-3 py-1.5 rounded text-[10px] font-bold transition-all uppercase tracking-wider",
                        sizingMode === 'fractional' ? "bg-white shadow-sm text-[#2D2D2D]" : "text-[#787774] hover:text-[#2D2D2D]"
                      )}
                    >
                      Fraction
                    </button>
                    <button
                      onClick={() => setSizingMode('fixed')}
                      className={cn(
                        "flex-1 px-3 py-1.5 rounded text-[10px] font-bold transition-all uppercase tracking-wider",
                        sizingMode === 'fixed' ? "bg-white shadow-sm text-[#2D2D2D]" : "text-[#787774] hover:text-[#2D2D2D]"
                      )}
                    >
                      Fixed
                    </button>
                  </div>
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    {sizingMode === 'fractional' ? <Percent className="size-3" /> : <DollarSign className="size-3" />}
                    {sizingMode === 'fractional' ? 'Risk % / Trade' : 'Risk $ / Trade'}
                  </label>
                  <input
                    type="number"
                    value={sizingMode === 'fractional' ? riskPerTrade : fixedRiskAmount}
                    onChange={(e) => sizingMode === 'fractional' ? setRiskPerTrade(Number(e.target.value)) : setFixedRiskAmount(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <Activity className="size-3" /> Trades
                  </label>
                  <input
                    type="number"
                    value={numTrades}
                    onChange={(e) => setNumTrades(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
                <div className="space-y-3">
                  <label className="notion-label flex items-center gap-2">
                    <RefreshCw className="size-3" /> Simulations
                  </label>
                  <input
                    type="number"
                    value={numSimulations}
                    onChange={(e) => setNumSimulations(Number(e.target.value))}
                    className="notion-input font-mono"
                  />
                </div>
              </section>
            </div>

            {/* Advanced Settings Group */}
            <div className="border border-[#EBEBEB] rounded-lg overflow-hidden">
              <div className="flex bg-[#F7F6F3] border-b border-[#EBEBEB]">
                <button 
                  onClick={() => setExpandedAdvanced(expandedAdvanced === 'betting' ? null : 'betting')}
                  className={cn(
                    "flex-1 py-3 px-4 text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-all",
                    expandedAdvanced === 'betting' ? "text-[#37352F] bg-white border-b-2 border-[#37352F]" : "text-[#787774] hover:text-[#37352F] hover:bg-[#F2F1EE]"
                  )}
                >
                  <Zap className="size-4" /> Betting
                </button>
                <button 
                  onClick={() => setExpandedAdvanced(expandedAdvanced === 'strategy' ? null : 'strategy')}
                  className={cn(
                    "flex-1 py-3 px-4 text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-all border-l border-[#EBEBEB]",
                    expandedAdvanced === 'strategy' ? "text-[#37352F] bg-white border-b-2 border-[#37352F]" : "text-[#787774] hover:text-[#37352F] hover:bg-[#F2F1EE]"
                  )}
                >
                  <TrendingDown className="size-4" /> Strategy
                </button>
                <button 
                  onClick={() => setExpandedAdvanced(expandedAdvanced === 'tooltip' ? null : 'tooltip')}
                  className={cn(
                    "flex-1 py-3 px-4 text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-all border-l border-[#EBEBEB]",
                    expandedAdvanced === 'tooltip' ? "text-[#37352F] bg-white border-b-2 border-[#37352F]" : "text-[#787774] hover:text-[#37352F] hover:bg-[#F2F1EE]"
                  )}
                >
                  <Info className="size-4" /> Chart
                </button>
              </div>

              <div className="p-8">
                {expandedAdvanced === 'betting' && (
                  <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#37352F] uppercase tracking-wider">
                        Exponential Betting
                      </h3>
                      <button
                        onClick={() => setEnableExponential(!enableExponential)}
                        className={cn(
                          "px-3 py-1 rounded text-xs font-semibold transition-all border",
                          enableExponential 
                            ? "bg-[#2383E2]/10 border-[#2383E2]/50 text-[#2383E2]" 
                            : "bg-[#F2F1EE] border-[#EBEBEB] text-[#787774]"
                        )}
                      >
                        {enableExponential ? 'Active' : 'Inactive'}
                      </button>
                    </div>

                    {enableExponential && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        <div className="space-y-2">
                          <label className="notion-label">Threshold (Wins)</label>
                          <input
                            type="number"
                            value={winStreakThreshold}
                            onChange={(e) => setWinStreakThreshold(Number(e.target.value))}
                            className="notion-input"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="notion-label">Risk Multiplier</label>
                          <input
                            type="number"
                            step="0.1"
                            value={riskMultiplier}
                            onChange={(e) => setRiskMultiplier(Number(e.target.value))}
                            className="notion-input"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="notion-label">Size Cap (x)</label>
                          <input
                            type="number"
                            value={maxMultiplier}
                            onChange={(e) => setMaxMultiplier(Number(e.target.value))}
                            className="notion-input"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {expandedAdvanced === 'strategy' && (
                  <div className="space-y-10 animate-in fade-in duration-300">
                    {/* Defensive Sizing */}
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-[#787774] uppercase tracking-wider">
                          Defensive Adjustment
                        </h4>
                        <button
                          onClick={() => setEnableDefensive(!enableDefensive)}
                          className={cn(
                            "px-3 py-1 rounded text-xs font-semibold transition-all border",
                            enableDefensive 
                              ? "bg-emerald-50 border-emerald-200 text-emerald-600" 
                              : "bg-[#F2F1EE] border-[#EBEBEB] text-[#787774]"
                          )}
                        >
                          {enableDefensive ? 'Active' : 'Inactive'}
                        </button>
                      </div>
                      {enableDefensive && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 animate-in fade-in duration-300">
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Loss Streak Threshold</label>
                            <input
                              type="number"
                              value={defensiveThreshold}
                              onChange={(e) => setDefensiveThreshold(Number(e.target.value))}
                              className="notion-input font-mono"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Risk Multiplier</label>
                            <input
                              type="number"
                              step="0.1"
                              value={defensiveMultiplier}
                              onChange={(e) => setDefensiveMultiplier(Number(e.target.value))}
                              className="notion-input font-mono"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Circuit Breaker */}
                    <div className="space-y-6 pt-6 border-t border-[#F2F1EE]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-[#787774] uppercase tracking-wider">
                          Strategy Circuit Breaker
                        </h4>
                        <button
                          onClick={() => setEnableCircuitBreaker(!enableCircuitBreaker)}
                          className={cn(
                            "px-3 py-1 rounded text-xs font-semibold transition-all border",
                            enableCircuitBreaker 
                              ? "bg-orange-50 border-orange-200 text-orange-600" 
                              : "bg-[#F2F1EE] border-[#EBEBEB] text-[#787774]"
                          )}
                        >
                          {enableCircuitBreaker ? 'Active' : 'Inactive'}
                        </button>
                      </div>
                      {enableCircuitBreaker && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 animate-in fade-in duration-300">
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Breaker Type</label>
                            <div className="flex bg-[#F2F1EE] p-1 rounded">
                              <button
                                onClick={() => setCircuitBreakerType('percentage')}
                                className={cn(
                                  "flex-1 py-1 text-[10px] font-bold rounded transition-all",
                                  circuitBreakerType === 'percentage' ? "bg-white shadow-sm text-[#37352F]" : "text-[#787774]"
                                )}
                              >
                                PERCENT
                              </button>
                              <button
                                onClick={() => setCircuitBreakerType('fixed')}
                                className={cn(
                                  "flex-1 py-1 text-[10px] font-bold rounded transition-all",
                                  circuitBreakerType === 'fixed' ? "bg-white shadow-sm text-[#37352F]" : "text-[#787774]"
                                )}
                              >
                                FIXED
                              </button>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Threshold</label>
                            <input
                              type="number"
                              value={circuitBreakerValue}
                              onChange={(e) => setCircuitBreakerValue(Number(e.target.value))}
                              className="notion-input font-mono"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Tail Hazards */}
                    <div className="space-y-6 pt-6 border-t border-[#F2F1EE]">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-[#787774] uppercase tracking-wider">
                          Black Swan Events
                        </h4>
                        <button
                          onClick={() => setEnableBlackSwan(!enableBlackSwan)}
                          className={cn(
                            "px-3 py-1 rounded text-xs font-semibold transition-all border",
                            enableBlackSwan 
                              ? "bg-rose-50 border-rose-200 text-rose-600" 
                              : "bg-[#F2F1EE] border-[#EBEBEB] text-[#787774]"
                          )}
                        >
                          {enableBlackSwan ? 'Active' : 'Inactive'}
                        </button>
                      </div>
                      {enableBlackSwan && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 animate-in fade-in duration-300">
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Probability (%)</label>
                            <input
                              type="number"
                              step="0.1"
                              value={blackSwanProb}
                              onChange={(e) => setBlackSwanProb(Number(e.target.value))}
                              className="notion-input"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="notion-label text-[10px]">Impact (% Capital)</label>
                            <input
                              type="number"
                              value={blackSwanImpact}
                              onChange={(e) => setBlackSwanImpact(Number(e.target.value))}
                              className="notion-input"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {expandedAdvanced === 'tooltip' && (
                  <div className="space-y-8 animate-in fade-in duration-300">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#37352F] uppercase tracking-wider">
                        Chart Controls
                      </h3>
                      <button
                        onClick={() => setTooltipConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
                        className={cn(
                          "px-3 py-1 rounded text-xs font-semibold transition-all border",
                          tooltipConfig.enabled 
                            ? "bg-blue-50 border-blue-200 text-blue-600" 
                            : "bg-[#F2F1EE] border-[#EBEBEB] text-[#787774]"
                        )}
                      >
                        {tooltipConfig.enabled ? 'Active' : 'Inactive'}
                      </button>
                    </div>

                    {tooltipConfig.enabled && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 animate-in fade-in duration-300">
                        {[
                          { id: 'showMedian', label: 'Median' },
                          { id: 'showMean', label: 'Mean' },
                          { id: 'showProbProfit', label: 'Profit Prob' },
                          { id: 'showProbRuin', label: 'Ruin Prob' },
                          { id: 'showProbTarget', label: 'Target Prob' },
                          { id: 'showStdDev', label: 'Volatility' },
                          { id: 'showCurrentPath', label: 'Paths' },
                        ].map((item) => (
                          <label key={item.id} className="flex items-center gap-3 cursor-pointer group">
                            <input
                              type="checkbox"
                              checked={tooltipConfig[item.id as keyof typeof tooltipConfig] as boolean}
                              onChange={() => setTooltipConfig(prev => ({ ...prev, [item.id]: !prev[item.id as keyof typeof tooltipConfig] }))}
                              className="w-4 h-4 rounded border-[#EBEBEB] text-[#2383E2] focus:ring-[#2383E2]/20"
                            />
                            <span className="text-xs text-[#787774] font-medium group-hover:text-[#37352F] tracking-tight">{item.label}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!expandedAdvanced && (
                  <div className="text-center py-10 space-y-3">
                    <div className="p-3 bg-[#F2F1EE] rounded-full w-fit mx-auto">
                      <Settings className="size-5 text-[#D3D1CB]" strokeWidth={2.5} />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#787774]">No category selected</p>
                      <p className="text-xs text-[#787774]/60">Choose a configuration group from the menu above.</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Education Centre */}
        {showEducation && (
          <section className="notion-card p-10 space-y-10 animate-in slide-in-from-top-4 duration-500">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#F8F5F2] rounded-lg border border-[#E6E1DC]">
                  <BookOpen className="text-[#2D2D2D] size-6" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[#2D2D2D]">Strategy Education Centre</h2>
                  <p className="text-[#5F5E5B] mt-1 text-sm font-medium">Master the mathematics of risk management and position sizing.</p>
                </div>
              </div>
              <button 
                onClick={() => setShowEducation(false)}
                className="text-[#ADAAA4] hover:text-[#2D2D2D] transition-colors font-bold text-xs uppercase tracking-widest"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {/* Kelly Criterion */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-[#2D2D2D]">
                  <Target className="size-4" />
                  <h3 className="font-bold uppercase tracking-widest text-[10px]">Kelly Criterion</h3>
                </div>
                <p className="text-sm text-[#5F5E5B] leading-relaxed">
                  A formula used to determine the optimal size of a series of bets. In trading, it helps find the balance between maximizing growth and minimizing the risk of ruin.
                </p>
                <div className="bg-[#F8F5F2] border border-[#E6E1DC] p-4 rounded-lg font-mono text-[11px] text-[#2D2D2D] text-center shadow-inner">
                  K% = (W * R - (1 - W)) / R
                </div>
                <p className="text-[10px] text-[#ADAAA4] italic leading-relaxed">
                  *W = Win Rate, R = Risk:Reward. Professionals often use "Half-Kelly" to account for volatility and psychology.
                </p>
              </div>

              {/* Risk of Ruin */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-rose-600">
                  <AlertTriangle className="size-4" />
                  <h3 className="font-bold uppercase tracking-widest text-[10px]">Risk of Ruin</h3>
                </div>
                <p className="text-sm text-[#5F5E5B] leading-relaxed">
                  The probability that you will lose enough capital to be unable to continue trading. This is non-linear; once you lose 50%, you need a 100% gain just to break even.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-rose-50 p-2.5 rounded border border-rose-100 text-center">
                    <div className="text-[10px] text-rose-600 font-bold uppercase tracking-tighter">20% Loss</div>
                    <div className="text-[11px] font-bold text-[#2D2D2D]">25% recovery</div>
                  </div>
                  <div className="bg-rose-100 p-2.5 rounded border border-rose-200 text-center">
                    <div className="text-[10px] text-rose-600 font-bold uppercase tracking-tighter">50% Loss</div>
                    <div className="text-[11px] font-bold text-[#2D2D2D]">100% recovery</div>
                  </div>
                </div>
              </div>

              {/* Expectancy */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-600">
                  <ArrowUpRight className="size-4" />
                  <h3 className="font-bold uppercase tracking-widest text-[10px]">Expectancy</h3>
                </div>
                <p className="text-sm text-[#5F5E5B] leading-relaxed">
                  The average amount you can expect to win (or lose) per dollar at risk. If your expectancy is negative, no amount of money management will save you.
                </p>
                <div className="bg-[#F8F5F2] border border-[#E6E1DC] p-4 rounded-lg font-mono text-[11px] text-[#2D2D2D] text-center shadow-inner">
                  Exp = (W * R) - (1 - W)
                </div>
                <p className="text-[10px] text-[#ADAAA4] italic leading-relaxed">
                  An expectancy of 0.2 means on average you earn $0.20 for every $1.00 risked.
                </p>
              </div>

              {/* Strategy Circuit Breaker */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-orange-600">
                  <ShieldAlert className="size-4" />
                  <h3 className="font-bold uppercase tracking-widest text-[10px]">Circuit Breaker</h3>
                </div>
                <p className="text-sm text-[#5F5E5B] leading-relaxed">
                  A portfolio-level trailing stop. It monitors your account's peak equity and halts the strategy if the balance drops below it by a defined amount.
                </p>
                <div className="bg-orange-50 p-3 rounded border border-orange-100 text-[10px] text-orange-600 leading-tight">
                  Unlike a trade-level stop, this protects the "Portfolio Curve" from black swan events or extreme losing streaks.
                </div>
                <p className="text-[10px] text-[#ADAAA4] italic leading-relaxed">
                  *Often used by professional fund managers to "hard stop" a strategy that has entered a period of unexpected regimes.
                </p>
              </div>

              {/* Statistical Outcomes */}
              <div className="lg:col-span-3 pt-6 border-t border-[#E6E1DC]">
                <div className="flex items-center gap-2 text-[#2D2D2D] mb-6">
                  <BarChart3 className="size-4" />
                  <h3 className="font-bold uppercase tracking-widest text-[10px]">Statistical Analysis</h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="space-y-2">
                    <h4 className="text-[10px] font-bold text-[#2D2D2D] uppercase tracking-wider">Percentiles</h4>
                    <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                      Monte Carlo simulations produce a range of outcomes. The <strong>Median (50th)</strong> is the middle result—half the simulations performed better, half worse.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-[10px] font-bold text-[#2D2D2D] uppercase tracking-wider">Probabilities</h4>
                    <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                      <strong>Prob. Profit</strong> shows how many paths are in the green. <strong>Prob. Ruin</strong> tracks paths that hit zero.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="text-[10px] font-bold text-[#2D2D2D] uppercase tracking-wider">Volatility</h4>
                    <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                      Standard deviation measures "spread". Lowering risk per trade will tighten this spread, making outcomes more predictable.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-[#F8F5F2] border border-[#E6E1DC] p-6 rounded-lg">
              <h4 className="text-[#2D2D2D] font-bold flex items-center gap-2 mb-2 text-sm">
                <Info className="size-4 text-[#2D2D2D]" />
                The "Gambler's Ruin" Warning
              </h4>
              <p className="text-xs text-[#5F5E5B] leading-relaxed">
                Even with a positive expectancy strategy, a string of losses is statistically guaranteed over a long enough timeline. This simulator helps you visualize those "unlucky" paths. If your <strong>Max Drawdown</strong> in the simulation exceeds your emotional pain threshold, you must reduce your <strong>Risk Per Trade</strong>, regardless of what the Kelly Criterion suggests.
              </p>
            </div>
          </section>
        )}

        {/* Strategy Optimizer Heatmap */}
        {showOptimizer && optimizerResults && (
          <section className="bg-white border border-[#EBEBEB] rounded-lg p-8 space-y-8 animate-in fade-in duration-500">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <h2 className="text-xl font-bold text-[#37352F] flex items-center gap-2">
                  <Zap className="text-[#2383E2] size-5" strokeWidth={2.5} />
                  Efficiency Heatmap
                </h2>
                <p className="text-[#787774] text-sm mt-0.5">Success probability across parameter variations.</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-[#787774] uppercase tracking-widest">X-Axis</span>
                  <select 
                    value={optimizerXAxis}
                    onChange={(e) => setOptimizerXAxis(e.target.value as any)}
                    className="notion-input !py-1 !text-[11px] !w-32"
                  >
                    <option value="wr">Win Rate</option>
                    <option value="rr">Risk:Reward</option>
                    <option value="risk">Risk Sizing</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-[#787774] uppercase tracking-widest">Y-Axis</span>
                  <select 
                    value={optimizerYAxis}
                    onChange={(e) => setOptimizerYAxis(e.target.value as any)}
                    className="notion-input !py-1 !text-[11px] !w-32"
                  >
                    <option value="wr">Win Rate</option>
                    <option value="rr">Risk:Reward</option>
                    <option value="risk">Risk Sizing</option>
                  </select>
                </div>
                <button 
                  onClick={runOptimizer}
                  className="notion-button !py-1.5 !px-4 mt-5"
                >
                  Refresh
                </button>
                <button 
                  onClick={() => setShowOptimizer(false)}
                  className="text-[#787774] hover:text-[#37352F] transition-colors text-sm font-medium mt-5"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[800px]">
                <div className="grid grid-cols-[120px_repeat(9,1fr)] gap-1">
                  {/* Header Row */}
                  <div className="h-10"></div>
                  {optimizerResults[0].map((cell, idx) => (
                    <div key={idx} className="text-center text-[10px] font-bold text-[#787774] uppercase tracking-widest flex items-center justify-center">
                      {optimizerXAxis === 'wr' ? `${cell.xVal}%` : optimizerXAxis === 'rr' ? `${cell.xVal}R` : sizingMode === 'fractional' ? `${cell.xVal}%` : `$${cell.xVal}`}
                    </div>
                  ))}

                  {/* Data Rows */}
                  {optimizerResults.map((row, i) => (
                    <React.Fragment key={i}>
                      <div className="h-10 flex items-center justify-end pr-4 text-[10px] font-bold text-[#787774] uppercase tracking-widest text-right">
                        {optimizerYAxis === 'wr' ? `${row[0].yVal}%` : optimizerYAxis === 'rr' ? `${row[0].yVal}R` : sizingMode === 'fractional' ? `${row[0].yVal}%` : `$${row[0].yVal}`}
                      </div>
                      {row.map((cell, j) => {
                        const prob = cell.prob;
                        let bgColor = 'bg-[#F7F6F3]';
                        let textColor = 'text-[#787774]';
                        
                        if (prob > 80) { bgColor = 'bg-[#2383E2]'; textColor = 'text-white'; }
                        else if (prob > 60) { bgColor = 'bg-[#2383E2]/70'; textColor = 'text-white'; }
                        else if (prob > 40) { bgColor = 'bg-[#2383E2]/40'; textColor = 'text-[#2383E2]'; }
                        else if (prob > 20) { bgColor = 'bg-[#F2F1EE]'; textColor = '#787774'; }
                        else if (prob > 5) { bgColor = 'bg-rose-50'; textColor = 'text-rose-600'; }
                        else { bgColor = 'bg-rose-100'; textColor = 'text-rose-800'; }

                        return (
                          <div 
                            key={j} 
                            className={cn(
                              "h-10 rounded-sm flex items-center justify-center transition-all cursor-default group relative",
                              bgColor
                            )}
                          >
                            <span className={cn("text-[11px] font-mono font-bold", textColor)}>
                              {prob.toFixed(0)}%
                            </span>
                          </div>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-4 border-t border-[#EBEBEB]">
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-sm bg-[#2383E2]"></div>
                <span className="text-[10px] text-[#787774] uppercase font-bold tracking-wider">Optimal Outcome</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="size-2 rounded-sm bg-rose-100"></div>
                <span className="text-[10px] text-[#787774] uppercase font-bold tracking-wider">High Risk Zone</span>
              </div>
            </div>
          </section>
        )}

        {results ? (
          <div className="space-y-12 animate-in fade-in duration-700">
            
            {/* Stats Panel */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { label: 'Success Rate', value: `${stats?.probTarget.toFixed(1)}%`, color: 'text-emerald-600' },
                { label: 'Risk of Ruin', value: `${stats?.probRuin.toFixed(1)}%`, color: 'text-rose-600' },
                { label: 'Median Final', value: `$${stats?.median.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, color: 'text-[#37352F]' },
                { label: 'Avg Max DD', value: `${stats?.avgMaxDD.toFixed(1)}%`, color: 'text-orange-600' }
              ].map((stat, i) => (
                <div key={i} className="bg-white border border-[#EBEBEB] p-6 rounded-lg shadow-sm">
                  <div className="text-[10px] text-[#787774] uppercase font-bold tracking-widest mb-2">{stat.label}</div>
                  <div className={cn("text-2xl font-mono font-bold tracking-tighter", stat.color)}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Main Charts Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
                         {/* Equity Curve */}
              <div className="lg:col-span-2 bg-white border border-[#EBEBEB] p-8 rounded-lg shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 mb-10">
                  <h3 className="text-lg font-bold text-[#37352F] flex items-center gap-2">
                    <TrendingUp className="size-5 text-[#2383E2]" strokeWidth={2.5} />
                    Equity Trajectory
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all', label: 'All Runs' },
                      { id: 'top-10', label: 'Top 10%' },
                      { id: 'bottom-10', label: 'Worst 10%' },
                      { id: 'target-hit', label: 'Success' },
                    ].map((filter) => (
                      <button
                        key={filter.id}
                        onClick={() => setPathFilter(filter.id as any)}
                        className={cn(
                          "px-3 py-1.5 rounded text-[10px] font-bold transition-all border",
                          pathFilter === filter.id 
                            ? "bg-blue-50 border-blue-100 text-blue-600" 
                            : "bg-[#F7F6F3] border-[#EBEBEB] text-[#787774] hover:text-[#37352F]"
                        )}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="h-[450px]">
                  {equityChartData && (
                    <Line
                      data={equityChartData}
                      plugins={[crosshairPlugin]}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        interaction: {
                          mode: 'index',
                          intersect: false,
                        },
                        plugins: {
                          legend: { display: false },
                          tooltip: { 
                            enabled: true,
                            backgroundColor: '#FFFFFF',
                            titleColor: '#37352F',
                            bodyColor: '#787774',
                            borderColor: '#EBEBEB',
                            borderWidth: 1,
                            cornerRadius: 4,
                            padding: 12,
                            titleFont: { size: 12, weight: 'bold' },
                            bodyFont: { size: 11, family: 'JetBrains Mono' },
                            callbacks: {
                              title: (context: any) => `Trade #${context[0].label}`,
                              label: (context: any) => {
                                if (context.dataset.label?.includes('(Avg)')) return null;
                                if (context.datasetIndex === 0) {
                                  const val = context.parsed.y;
                                  return `Equity: $${val.toLocaleString()}`;
                                }
                                return null;
                              },
                            }
                          },
                        },
                        scales: {
                          x: {
                            grid: { display: false },
                            ticks: { color: '#A4A39E', font: { size: 10 } }
                          },
                          y: {
                            grid: { color: '#F2F1EE' },
                            ticks: { 
                              color: '#A4A39E', 
                              font: { size: 10, family: 'JetBrains Mono' },
                              callback: (val) => `$${Number(val).toLocaleString()}`
                            }
                          }
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Summary Analytics */}
              <div className="bg-[#F7F6F3] border border-[#EBEBEB] p-8 rounded-lg flex flex-col shadow-sm">
                <div className="flex items-center justify-between mb-8">
                  <h3 className="text-sm font-bold text-[#37352F] uppercase tracking-widest">Analytics Log</h3>
                  <button
                    onClick={exportToCSV}
                    className="notion-button !py-1 px-3 !text-[10px]"
                  >
                    CSV
                  </button>
                </div>
                <div className="space-y-6 font-mono text-[13px] flex-1">
                  {[
                    { label: 'Mean Ending', value: `$${stats?.mean.toLocaleString()}`, color: 'text-[#37352F]' },
                    { label: 'Peak Equity', value: `$${stats?.best.toLocaleString()}`, color: 'text-emerald-600' },
                    { label: 'Survival Floor', value: `$${stats?.worstNonRuined.toLocaleString()}`, color: 'text-rose-600' },
                    { label: 'Avg Speed', value: `${stats?.avgTradesToTarget.toFixed(0)} trds`, color: 'text-blue-600' },
                  ].map((row, i) => (
                    <div key={i} className="flex justify-between border-b border-[#EBEBEB] pb-3">
                      <span className="text-[#787774] font-sans text-[11px] font-semibold uppercase">{row.label}</span>
                      <span className={cn("font-bold", row.color)}>{row.value}</span>
                    </div>
                  ))}
                  
                  <div className="pt-4">
                    <div className="text-[10px] text-[#A4A39E] uppercase font-bold mb-4 tracking-widest">Percentile Cases</div>
                    <div className="space-y-3">
                      {[
                        { label: '90th Cluster', val: stats?.percentiles.p90 },
                        { label: '75th Cluster', val: stats?.percentiles.p75 },
                        { label: 'Median Mark', val: stats?.percentiles.p50 },
                        { label: '25th Cluster', val: stats?.percentiles.p25 },
                        { label: '10th Cluster', val: stats?.percentiles.p10 },
                      ].map((p, idx) => (
                        <div key={idx} className="flex justify-between text-[12px]">
                          <span className="text-[#787774]">{p.label}</span>
                          <span className="text-[#37352F] font-bold">${p.val?.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-8 border-t border-[#EBEBEB] mt-auto">
                    <div className="text-[10px] text-[#A4A39E] uppercase font-bold mb-3 tracking-widest">Isolate Path</div>
                    <div className="flex gap-2">
                       <input
                        type="number"
                        placeholder="ID..."
                        className="notion-input !py-2 !text-[11px] flex-1"
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '') setPathFilter('all');
                          else {
                            const id = parseInt(val);
                            if (!isNaN(id)) setPathFilter(`path-${id}`);
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Distributions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
              
              <div className="bg-white border border-[#EBEBEB] p-8 rounded-lg shadow-sm">
                <h3 className="text-sm font-bold text-[#37352F] mb-10 uppercase tracking-widest">Ending Equity Spread</h3>
                <div className="h-[300px]">
                  {histogramData && (
                    <Bar
                      data={histogramData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                          x: { grid: { display: false }, ticks: { color: '#A4A39E', font: { size: 9 } } },
                          y: { grid: { color: '#F2F1EE' }, ticks: { color: '#A4A39E', font: { size: 9 } } }
                        }
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="bg-white border border-[#EBEBEB] p-8 rounded-lg shadow-sm">
                <h3 className="text-sm font-bold text-[#37352F] mb-10 uppercase tracking-widest">Drawdown Intensity</h3>
                <div className="h-[300px]">
                  {drawdownHistogramData && (
                    <Bar
                      data={drawdownHistogramData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } },
                        scales: {
                          x: { grid: { display: false }, ticks: { color: '#A4A39E', font: { size: 9 } } },
                          y: { grid: { color: '#F2F1EE' }, ticks: { color: '#A4A39E', font: { size: 9 } } }
                        }
                      }}
                    />
                  )}
                </div>
              </div>

            </div>

            {/* Sequence log table */}
            <div className="bg-white border border-[#EBEBEB] p-8 rounded-lg shadow-sm">
              <div className="flex items-center justify-between mb-10">
                <h3 className="text-sm font-bold text-[#37352F] uppercase tracking-widest">Sequence Log (Top 50)</h3>
                <div className="text-[10px] text-[#A4A39E] font-medium">Click headers to sort</div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px] border-separate border-spacing-y-1.5">
                  <thead>
                    <tr className="text-[#A4A39E] text-[10px] uppercase font-bold tracking-widest">
                      <th className="pb-4 px-4 cursor-pointer hover:text-[#37352F]" onClick={() => requestSort('id')}>ID</th>
                      <th className="pb-4 px-4 cursor-pointer hover:text-[#37352F]" onClick={() => requestSort('finalBalance')}>Final Equity</th>
                      <th className="pb-4 px-4 cursor-pointer hover:text-[#37352F]" onClick={() => requestSort('maxDrawdown')}>Max Drawdown</th>
                      <th className="pb-4 px-4 cursor-pointer hover:text-[#37352F]" onClick={() => requestSort('status')}>Outcome</th>
                      <th className="pb-4 px-4 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPathData.slice(0, 50).map((path) => (
                      <tr 
                        key={path.id} 
                        className={cn(
                          "transition-all cursor-pointer group",
                          pathFilter === `path-${path.id}` ? "bg-blue-50" : "hover:bg-[#F7F6F3]"
                        )}
                        onClick={() => setPathFilter(`path-${path.id}`)}
                      >
                        <td className="py-3 px-4 text-[#787774] font-mono text-[11px]">#{path.id}</td>
                        <td className="py-3 px-4 font-mono font-bold text-[#37352F]">${path.finalBalance.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                        <td className="py-3 px-4 font-mono text-orange-600 font-medium">{path.maxDrawdown.toFixed(1)}%</td>
                        <td className="py-3 px-4">
                          <span className={cn(
                            "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                            path.status === 'Target Hit' ? "bg-emerald-50 text-emerald-600" :
                            path.status === 'Ruined' ? "bg-rose-50 text-rose-600" :
                            "bg-[#F2F1EE] text-[#787774]"
                          )}>
                            {path.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className={cn(
                            "text-[10px] font-bold tracking-tight py-1.5 px-4 rounded inline-block uppercase transition-all shadow-sm",
                            pathFilter === `path-${path.id}` ? "bg-blue-600 text-white" : "text-[#2383E2] bg-blue-50 opacity-0 group-hover:opacity-100"
                          )}>
                            {pathFilter === `path-${path.id}` ? 'Current' : 'Select'}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-40 bg-[#F7F6F3] border-2 border-dashed border-[#EBEBEB] rounded-lg">
            <TrendingUp className="size-12 text-[#A4A39E] mb-6 opacity-20" />
            <h2 className="text-xl font-bold text-[#787774]">Ready to Simulate</h2>
            <p className="text-[#A4A39E] mt-2 text-sm">Configure your parameters and run the engine.</p>
          </div>
        )}

        {/* History Section */}
        {history.length > 0 && (
          <section className="space-y-10 pt-20 border-t border-[#EBEBEB]">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#37352F] flex items-center gap-3">
                <History className="text-[#2383E2] size-6" strokeWidth={2.5} />
                Simulation Archive
              </h2>
              <button
                onClick={() => setHistory([])}
                className="text-[10px] font-bold text-[#A4A39E] hover:text-rose-600 uppercase tracking-widest flex items-center gap-2 transition-colors px-3 py-1.5 border border-transparent hover:border-rose-100 hover:bg-rose-50 rounded"
              >
                <Trash2 className="size-3" /> Clear Archive
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6">
              {history.map((item) => (
                <div key={item.id} className="bg-white border border-[#EBEBEB] rounded-lg p-8 shadow-sm hover:border-[#2383E2]/30 transition-all group relative overflow-hidden">
                  <div className="flex flex-col lg:flex-row justify-between gap-10">
                    {/* Params Summary */}
                    <div className="space-y-6 min-w-[280px]">
                      <div className="flex items-center gap-3 text-[#A4A39E] text-[11px] font-bold uppercase tracking-widest">
                        <Clock className="size-3.5" />
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        <span className="mx-1">•</span>
                        {item.params.numSimulations} Iterations
                      </div>
                      <div className="grid grid-cols-2 gap-x-8 gap-y-4">
                        {[
                          { label: 'Win Rate', val: `${item.params.winRate}%` },
                          { label: 'Ratio (R:R)', val: item.params.riskReward },
                          { label: 'Risk Model', val: item.params.sizingMode === 'fractional' ? `${item.params.riskPerTrade}% Frac` : `$${item.params.fixedRiskAmount} Fixed` },
                          { label: 'Window', val: `${item.params.numTrades} trds` },
                        ].map((stat, idx) => (
                          <div key={idx}>
                            <div className="text-[9px] uppercase text-[#A4A39E] font-extrabold tracking-widest mb-1">{stat.label}</div>
                            <div className="text-[13px] font-mono font-bold text-[#37352F]">{stat.val}</div>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {item.params.enableExponential && <span className="px-2 py-0.5 bg-blue-50 text-blue-600 text-[9px] font-bold rounded">Exponential</span>}
                        {item.params.enableDefensive && <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 text-[9px] font-bold rounded">Defensive</span>}
                        {item.params.blackSwanProb > 0 && <span className="px-2 py-0.5 bg-rose-50 text-rose-600 text-[9px] font-bold rounded">Tail Risk</span>}
                      </div>
                    </div>

                    {/* Performance Metrics */}
                    <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-4 px-8 border-l border-[#F2F1EE]">
                       {[
                        { label: 'Success %', val: `${item.stats.probTarget.toFixed(1)}%`, color: 'text-emerald-600' },
                        { label: 'Ruin %', val: `${item.stats.probRuin.toFixed(1)}%`, color: 'text-rose-600' },
                        { label: 'Median End', val: `$${item.stats.median.toLocaleString()}`, color: 'text-[#37352F]' },
                        { label: 'Max DD', val: `${item.stats.avgMaxDD.toFixed(1)}%`, color: 'text-orange-600' }
                      ].map((stat, idx) => (
                        <div key={idx} className="flex flex-col justify-center">
                          <div className="text-[9px] uppercase text-[#A4A39E] font-bold tracking-widest mb-1">{stat.label}</div>
                          <div className={cn("text-lg font-mono font-bold", stat.color)}>{stat.val}</div>
                        </div>
                      ))}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center justify-end pl-8 border-l border-[#F2F1EE]">
                      <button 
                         onClick={() => {
                           setResults({ 
                             paths: item.paths, 
                             simulations: [], 
                             finalBalances: item.finalBalances,
                             maxDrawdowns: [],
                             ruinedCount: 0,
                             targetHitCount: 0,
                             tradesToTarget: [],
                             isRuined: [],
                             isTargetHit: [],
                             ruinIndices: [],
                             targetIndices: [],
                             maxWinStreaks: [],
                             maxLossStreaks: [],
                             maxWinStreakGains: [],
                             maxLossStreakDrawdowns: [],
                             isCircuitBreakerHit: [],
                             circuitBreakerIndices: [],
                             circuitBreakerCount: 0
                            } as SimulationResult);
                           setStartingBalance(item.params.startingBalance);
                           setTargetBalance(item.params.targetBalance);
                           window.scrollTo({ top: 0, behavior: 'smooth' });
                         }}
                        className="notion-button !py-2 !px-5 flex items-center gap-2 group-hover:bg-[#2383E2] group-hover:text-white transition-all shadow-sm"
                      >
                        <RefreshCw className="size-3.5" />
                        Restore Run
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      
      {/* Loading Overlay */}
      {(isLoading || isOptimizing) && (
        <div className="fixed inset-0 bg-[#FBF9F5]/90 backdrop-blur-sm z-50 flex flex-col items-center justify-center animate-in fade-in duration-300">
          <div className="bg-white p-10 rounded-2xl shadow-xl border border-[#E6E1DC] flex flex-col items-center max-w-sm w-full mx-4">
            <div className="relative mb-8">
              <div className="absolute inset-0 bg-[#2D2D2D]/5 rounded-full animate-ping" />
              <div className="relative p-5 bg-white rounded-full border border-[#E6E1DC]">
                <Activity className="size-8 text-[#2D2D2D] animate-pulse" />
              </div>
            </div>
            <h3 className="text-xl font-bold text-[#2D2D2D] mb-2">{isLoading ? 'Simulating Paths' : 'Optimizing Edge'}</h3>
            <p className="text-xs text-[#5F5E5B] text-center mb-8 leading-relaxed">
              {isOptimizing 
                ? 'Running 14,400 mini-simulations to find the sweet spot across parameter variations...' 
                : `Calculating ${numSimulations.toLocaleString()} mathematical trajectories to map your risk landscape.`}
            </p>
            <div className="w-full bg-[#F8F5F2] h-1.5 rounded-full overflow-hidden border border-[#E6E1DC]">
              <div className="h-full bg-[#2D2D2D] animate-shimmer" style={{ width: '40%' }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
