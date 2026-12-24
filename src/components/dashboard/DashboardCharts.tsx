'use client';

import * as React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  CartesianGrid,
} from 'recharts';
import { GlassCard } from '@/components/glass';

export interface DailyTrendPoint {
  date: string;
  salesRupees: number;
  collectionsRupees: number;
}

export interface ProductDistributionPoint {
  name: string;
  sacks: number;
  revenueRupees: number;
}

export function DashboardCharts({
  trendData,
  productData,
}: {
  trendData: DailyTrendPoint[];
  productData: ProductDistributionPoint[];
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <GlassCard className="p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Sales vs Collections (Last 7 Days)
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Sales revenue compared against actual cash/UPI/bank collections
          </p>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#176B50" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#176B50" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="collGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#68B99A" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#68B99A" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="salesRupees"
                name="Sales (₹)"
                stroke="#176B50"
                fill="url(#salesGrad)"
                strokeWidth={2}
              />
              <Area
                type="monotone"
                dataKey="collectionsRupees"
                name="Collections (₹)"
                stroke="#16A34A"
                fill="url(#collGrad)"
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>

      <GlassCard className="p-5">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Product Sales Distribution (Sacks)
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Sacks sold across onion grades
          </p>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={productData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--glass-border)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--glass-border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Bar dataKey="sacks" name="Sacks Sold" fill="#176B50" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </GlassCard>
    </div>
  );
}
