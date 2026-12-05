import {useState} from 'react';
import {DateFilterDropdown} from '../../common/filters';
const toYmd=(date:Date)=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
import {AreaChart,Area,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer} from 'recharts';
import {useTranslation} from '../../../i18n/translations';
import {displayDate} from '../../../lib/workflowHub';
const INK='text-gray-900 dark:text-white',MUTED='text-gray-500 dark:text-gray-400',INNER='border border-gray-200 dark:border-slate-700';
type Props={name:string;className?:string;rangeStart:string;rangeEnd:string;range?: 'weekly'|'custom';setRange?:(value:'weekly'|'custom')=>void;customStart?:string;setCustomStart?:(value:string)=>void;customEnd?:string;setCustomEnd?:(value:string)=>void;isDark:boolean;chartData:{name:string;created:number;doing:number;done:number}[];hideDateFilter?:boolean};
export function DashboardAllocationChart({name,rangeStart,rangeEnd,range='weekly',setRange,customStart='',setCustomStart,customEnd='',setCustomEnd,isDark,chartData,className,hideDateFilter=false}:Props){const {t, lang}=useTranslation();const [calendarFilter,setCalendarFilter]=useState('this_week');const [dateFilterOpen,setDateFilterOpen]=useState(false);return (<>
          {/* Chart */}
          <div className={className || `sm:col-span-2 ${INNER} rounded-[13px] px-4 pt-[15px] pb-[10px] grid grid-rows-[auto_1fr_auto] min-w-0`}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
              <div>
                <strong className={`text-sm ${INK}`}>{t('dashboard.taskAllocation')}</strong>
                <p className={`text-xs mt-[3px] ${MUTED}`}>{name} · {displayDate(rangeStart)} — {displayDate(rangeEnd)}</p>
              </div>
              {!hideDateFilter && (
              <DateFilterDropdown
                calendarFilter={calendarFilter}
                customStartDate={range === 'custom' ? customStart : ''}
                customEndDate={range === 'custom' ? customEnd : ''}
                onSelectPreset={(preset) => {
                  setCalendarFilter(preset);
                  if (preset === 'this_week' || preset === 'all') {
                    setRange?.('weekly');
                  } else if (preset === 'this_month') {
                    const now = new Date();
                    const start = new Date(now.getFullYear(), now.getMonth(), 1);
                    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
                    setCustomStart?.(toYmd(start));
                    setCustomEnd?.(toYmd(end));
                    setRange?.('custom');
                  } else {
                    setRange?.('weekly');
                  }
                }}
                onApplyCustomRange={(start, end) => {
                  setCalendarFilter('custom');
                  setCustomStart?.(start);
                  setCustomEnd?.(end);
                  setRange?.('custom');
                }}
                onClear={() => {
                  setCalendarFilter('this_week');
                  setRange?.('weekly');
                }}
                isOpen={dateFilterOpen}
                onToggle={() => setDateFilterOpen(!dateFilterOpen)}
                onClose={() => setDateFilterOpen(false)}
                align="right"
                compact
                defaultFilterKey="this_week"
                triggerClassName={`hw-action-btn inline-grid grid-flow-col auto-cols-max items-center gap-1.5 h-7 px-2.5 rounded-[8px] text-[11px] font-semibold shadow-2xs transition-all cursor-pointer ${
                  dateFilterOpen || range === 'custom' || calendarFilter !== 'this_week'
                    ? 'bg-[#002e6d] text-white border border-[#002e6d] hover:bg-[#002558] dark:bg-sky-500 dark:text-slate-950 dark:border-sky-400 dark:hover:bg-sky-400'
                    : 'bg-gradient-to-b from-blue-50/95 to-blue-100/75 border border-blue-200/80 text-[#002e6d] hover:from-blue-100 hover:to-blue-200/80 dark:from-slate-800/90 dark:to-slate-800/70 dark:border-sky-500/25 dark:text-sky-200 dark:hover:border-sky-400/50'
                }`}
              />
              )}
            </div>
            <div className="w-full mt-2 min-h-0 h-full motion-chart-reveal">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ left: -20, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="colorCreated" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={isDark ? 0.34 : 0.24} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorDoing" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={isDark ? 0.28 : 0.2} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorDone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={isDark ? 0.3 : 0.22} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={isDark ? '#334155' : '#e2e8f0'} strokeOpacity={isDark ? 0.25 : 0.6} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 10 }} dy={8} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 10 }} />
                <Tooltip
                  cursor={{ stroke: isDark ? '#475569' : '#cbd5e1', strokeWidth: 1 }}
                  formatter={(v, name) => [v + (lang === 'vi' ? ' việc' : ' tasks'), String(name).charAt(0).toUpperCase() + String(name).slice(1)]}
                  separator=" "
                  contentStyle={{
                    fontSize: 11,
                    borderRadius: 10,
                    background: isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.96)',
                    color: isDark ? '#e2e8f0' : '#0f172a',
                    border: `1px solid ${isDark ? 'rgba(148, 197, 255, 0.22)' : 'rgba(15, 42, 86, 0.14)'}`,
                    boxShadow: isDark
                      ? '0 10px 24px -6px rgba(0, 0, 0, 0.6)'
                      : '0 10px 24px -6px rgba(0, 46, 109, 0.16)',
                  }}
                />
                <Area type="monotone" dataKey="created" name={t('dashboard.createdArea')} stroke="#6366f1" fill="url(#colorCreated)" strokeWidth={2.2} activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: '#6366f1' }} />
                <Area type="monotone" dataKey="doing" name={lang==='vi'?'Cập nhật đang làm':'Updated open tasks'} stroke="#0ea5e9" fill="url(#colorDoing)" strokeWidth={2.2} activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: '#0ea5e9' }} />
                <Area type="monotone" dataKey="done" name={t('dashboard.completedArea')} stroke="#10b981" fill="url(#colorDone)" strokeWidth={2.2} activeDot={{ r: 4, strokeWidth: 2, stroke: isDark ? '#0f172a' : '#ffffff', fill: '#10b981' }} />
              </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="grid grid-flow-col auto-cols-max items-center justify-center gap-2 pt-2 text-[10.5px] font-medium">
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-700/50 text-indigo-700 dark:text-indigo-300">
                <span>{t('dashboard.createdArea')}</span>
              </span>
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-full bg-sky-50/90 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-700/50 text-sky-700 dark:text-sky-300">
                <span>{lang === 'vi' ? 'Cập nhật đang làm' : 'Updated open tasks'}</span>
              </span>
              <span className="inline-grid grid-flow-col auto-cols-max items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-700/50 text-emerald-700 dark:text-emerald-300">
                <span>{t('dashboard.completedArea')}</span>
              </span>
            </div>
          </div>

</>);}
