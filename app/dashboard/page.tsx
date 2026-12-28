'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Info, AlertTriangle, XCircle, Bug, Search, Filter, RefreshCw, ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/components/AuthContext';

interface Log {
  _id: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  event: string;
  source: string;
  metadata?: any;
  timestamp: string;
  apiKeyId: { name: string };
}

const levelConfig = {
  info: { icon: Info, color: 'text-blue-600', bg: 'bg-blue-50', border: 'border-blue-200' },
  warn: { icon: AlertTriangle, color: 'text-yellow-600', bg: 'bg-yellow-50', border: 'border-yellow-200' },
  error: { icon: XCircle, color: 'text-red-600', bg: 'bg-red-50', border: 'border-red-200' },
  debug: { icon: Bug, color: 'text-gray-600', bg: 'bg-gray-50', border: 'border-gray-200' },
};

export default function DashboardPage() {
  const router = useRouter();
  const { isSuperUser } = useAuth();
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({
    level: '',
    source: '',
    search: '',
    startDate: '',
    endDate: ''
  });
  const [sources, setSources] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<{type: 'success' | 'error', message: string} | null>(null);

  const deleteOldLogs = async (period: '2weeks' | '1month' | '3months') => {
    try {
      setIsDeleting(true);
      setDeleteMessage(null);
      
      const response = await fetch('/api/logs', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ period }),
      });

      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || data.message || 'Failed to delete logs');
      }

      setDeleteMessage({
        type: 'success',
        message: `Successfully deleted ${data.deletedCount} logs older than ${period}`
      });
      
      // Refresh the logs list
      fetchLogs();
    } catch (error) {
      console.error('Error deleting logs:', error);
      setDeleteMessage({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to delete logs'
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const fetchLogs = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: page.toString(),
        limit: '50',
        ...(filters.level && { level: filters.level }),
        ...(filters.source && { source: filters.source }),
        ...(filters.search && { search: filters.search }),
      });

      // Format dates for the API
      const queryParams = new URLSearchParams(params);
      if (filters.startDate) {
        queryParams.set('startDate', new Date(filters.startDate).toISOString());
      }
      if (filters.endDate) {
        queryParams.set('endDate', new Date(filters.endDate).toISOString());
      }

      const response = await fetch(`/api/logs?${queryParams.toString()}`);
      
      if (response.status === 401) {
        router.push('/login');
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to fetch logs');
      }

      setLogs(data.logs);
      setTotalPages(data.pagination.pages);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [page, filters]);

  // Fetch available sources on component mount
  useEffect(() => {
    const fetchSources = async () => {
      try {
        const response = await fetch('/api/logs/sources');
        const data = await response.json();
        if (response.ok) {
          setSources(data.sources || []);
        }
      } catch (error) {
        console.error('Error fetching sources:', error);
      }
    };

    fetchSources();
  }, []);

  const handleFilterChange = (key: string, value: string) => {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <h1 className="text-2xl font-bold">Logs</h1>
          {isSuperUser && (
            <div className="relative group">
              <button 
                className="flex items-center px-3 py-2 text-sm bg-red-50 text-red-600 rounded-md border border-red-200 hover:bg-red-100 disabled:opacity-50"
                disabled={isDeleting}
              >
                Delete Old Logs
                <ChevronDown className="ml-1 w-4 h-4" />
              </button>
              <div className="absolute left-0 mt-1 w-48 bg-white rounded-md shadow-lg py-1 z-10 hidden group-hover:block">
                <button 
                  onClick={() => deleteOldLogs('2weeks')}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                  disabled={isDeleting}
                >
                  Older than 2 weeks
                </button>
                <button 
                  onClick={() => deleteOldLogs('1month')}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                  disabled={isDeleting}
                >
                  Older than 1 month
                </button>
                <button 
                  onClick={() => deleteOldLogs('3months')}
                  className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                  disabled={isDeleting}
                >
                  Older than 3 months
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          onClick={fetchLogs}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-all font-medium"
        >
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Main Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Filter className="w-4 h-4 inline mr-1" />
              Level
            </label>
            <div className="relative">
              <select
                value={filters.level}
                onChange={(e) => handleFilterChange('level', e.target.value)}
                className="w-full appearance-none bg-white border border-gray-300 rounded-lg pl-3 pr-8 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              >
                <option value="">All Levels</option>
                <option value="info">Info</option>
                <option value="warn">Warning</option>
                <option value="error">Error</option>
                <option value="debug">Debug</option>
              </select>
              <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                <ChevronDown className="w-4 h-4 text-gray-500" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Source
            </label>
            <div className="relative">
              <select
                value={filters.source}
                onChange={(e) => handleFilterChange('source', e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none appearance-none bg-white"
              >
                <option value="">All Sources</option>
                {sources.map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-700">
                <ChevronDown className="w-4 h-4" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              <Search className="w-4 h-4 inline mr-1" />
              Search
            </label>
            <input
              type="text"
              value={filters.search}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              placeholder="Search messages..."
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
            />
          </div>
        </div>

        {/* Date Range Filters - Separate Row */}
        <div className="mt-4 pt-4 border-t border-gray-100">
          <h3 className="text-sm font-medium text-gray-700 mb-3">Date Range</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Start Date & Time
              </label>
              <input
                type="datetime-local"
                value={filters.startDate}
                onChange={(e) => handleFilterChange('startDate', e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                End Date & Time
              </label>
              <input
                type="datetime-local"
                value={filters.endDate}
                onChange={(e) => handleFilterChange('endDate', e.target.value)}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Error Message */}
      {deleteMessage && (
        <div className={`mb-4 p-3 rounded-md ${
          deleteMessage.type === 'success' 
            ? 'bg-green-50 text-green-800 border border-green-200' 
            : 'bg-red-50 text-red-800 border border-red-200'
        }`}>
          {deleteMessage.message}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <p className="text-sm text-red-800">{error}</p>
        </div>
      )}

      {/* Logs List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-gray-300 border-t-blue-600"></div>
            <p className="mt-4 text-gray-600">Loading logs...</p>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center">
            <AlertCircle className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <p className="text-gray-600">No logs found</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {logs.map((log) => {
              const config = levelConfig[log.level];
              const Icon = config.icon;
              return (
                <details key={log._id} className="group border-b border-gray-50 last:border-0">
                  <summary className="flex items-center gap-3 px-4 py-2 hover:bg-gray-50 cursor-pointer list-none [&::-webkit-details-marker]:hidden transition-colors">
                    <div className={`${config.bg} ${config.border} border rounded p-1 flex-shrink-0`}>
                      <Icon className={`w-4 h-4 ${config.color}`} />
                    </div>
                    
                    <span className="text-[11px] text-gray-500 whitespace-nowrap w-32 font-mono">
                      {format(new Date(log.timestamp), 'MMM dd, HH:mm:ss')}
                    </span>

                    <div className="flex-1 min-w-0 flex items-center gap-2">
                      <p className="text-sm text-gray-900 truncate">
                        <span className="font-semibold">{log.event}</span>
                        {log.metadata?.message && (
                          <span className="text-gray-500 ml-2 italic text-xs">- {log.metadata.message}</span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-gray-400">
                      <span className="hidden md:inline whitespace-nowrap">
                        {log.source}
                      </span>
                      <ChevronDown className="w-4 h-4 group-open:rotate-180 transition-transform" />
                    </div>
                  </summary>
                  
                  <div className="px-4 pb-4 pt-2 bg-gray-50 border-t border-gray-100">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 mb-3 text-xs">
                      <div className="flex justify-between border-b border-gray-200 py-1">
                        <span className="text-gray-500 font-medium">Source:</span>
                        <span className="text-gray-900">{log.source}</span>
                      </div>
                      <div className="flex justify-between border-b border-gray-200 py-1">
                        <span className="text-gray-500 font-medium">API Key:</span>
                        <span className="text-gray-900">{log.apiKeyId?.name || 'Unknown'}</span>
                      </div>
                      <div className="flex justify-between border-b border-gray-200 py-1">
                        <span className="text-gray-500 font-medium">Full Timestamp:</span>
                        <span className="text-gray-900">{format(new Date(log.timestamp), 'yyyy-MM-dd HH:mm:ss.SSS')}</span>
                      </div>
                      <div className="flex justify-between border-b border-gray-200 py-1">
                        <span className="text-gray-500 font-medium">Log ID:</span>
                        <span className="text-gray-900 font-mono text-[10px]">{log._id}</span>
                      </div>
                    </div>
                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <div className="mt-3">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Metadata</p>
                        <pre className="p-3 bg-white border border-gray-200 rounded-lg text-[11px] overflow-x-auto font-mono text-gray-700 shadow-sm">
                          {JSON.stringify(log.metadata, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-4 mb-6">
          <button
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page === 1}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            Previous
          </button>
          <span className="text-gray-600">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage(Math.min(totalPages, page + 1))}
            disabled={page === totalPages}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
