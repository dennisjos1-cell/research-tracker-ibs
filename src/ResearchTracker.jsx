import React, { useState, useMemo } from 'react';
import {
  Search, BookOpen, Award, BarChart3, Users, Download,
  CheckCircle2, ExternalLink, RefreshCw, Plus, Trash2,
  Building2, FileText, Globe, AlertCircle, Sparkles, Filter
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';

const OPENALEX_BASE = 'https://api.openalex.org';
const CROSSREF_BASE = 'https://api.crossref.org/works';

// Common colors for charts
const COLORS = ['#1e3a8a', '#0284c7', '#0d9488', '#d97706', '#7c3aed', '#64748b'];

export default function ResearchTracker() {
  const [activeTab, setActiveTab] = useState('affiliation'); // 'affiliation' | 'dashboard' | 'doi' | 'publications' | 'accreditation'
  const [publications, setPublications] = useState([]);
  const [affiliationQuery, setAffiliationQuery] = useState('IBS Hyderabad');
  const [affiliationResults, setAffiliationResults] = useState([]);
  const [isSearchingAffil, setIsSearchingAffil] = useState(false);
  const [affilError, setAffilError] = useState('');

  // DOI Verifier State
  const [doiInput, setDoiInput] = useState('');
  const [doiResult, setDoiResult] = useState(null);
  const [isVerifyingDoi, setIsVerifyingDoi] = useState(false);
  const [doiError, setDoiError] = useState('');

  // Filter State for Publications Table
  const [searchFilter, setSearchFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');

  // Helper to reconstruct abstract if needed (unused here but clean)
  const formatAuthors = (authorships = []) => {
    if (!authorships.length) return 'Unknown Author';
    return authorships
      .map((a) => a?.author?.display_name || a?.raw_author_name)
      .filter(Boolean)
      .join(', ');
  };

  // Search OpenAlex by institutional affiliation
  const handleAffiliationSearch = async (queryOverride) => {
    const q = (queryOverride ?? affiliationQuery).trim();
    if (!q) return;
    setIsSearchingAffil(true);
    setAffilError('');
    try {
      // Search OpenAlex works matching the affiliation string in raw_affiliation_strings or institution search
      const instRes = await fetch(
        `${OPENALEX_BASE}/institutions?search=${encodeURIComponent(q)}&per-page=3`
      );
      let institutionId = null;
      if (instRes.ok) {
        const instData = await instRes.json();
        if (instData.results && instData.results.length > 0) {
          institutionId = instData.results[0].id.replace('https://openalex.org/', '');
        }
      }

      const worksUrl = institutionId
        ? `${OPENALEX_BASE}/works?filter=authorships.institutions.id:${institutionId}&sort=publication_year:desc&per-page=25`
        : `${OPENALEX_BASE}/works?search=${encodeURIComponent(q)}&sort=publication_year:desc&per-page=25`;

      const res = await fetch(worksUrl);
      if (!res.ok) throw new Error('Failed to fetch from OpenAlex API.');
      const data = await res.json();

      const mapped = (data.results || []).map((work) => ({
        id: work.id,
        title: work.title || 'Untitled Publication',
        authors: formatAuthors(work.authorships),
        journal:
          work.primary_location?.source?.display_name ||
          work.host_venue?.display_name ||
          'Journal / Source Not Listed',
        issn: work.primary_location?.source?.issn_l || 'N/A',
        year: work.publication_year || 'N/A',
        doi: work.doi ? work.doi.replace('https://doi.org/', '') : '',
        citations: work.cited_by_count || 0,
        type: work.type || 'article',
        openAccess: Boolean(work.open_access?.is_oa),
        sourceApi: 'OpenAlex',
      }));

      setAffiliationResults(mapped);
    } catch (err) {
      setAffilError(err.message || 'Unable to query OpenAlex right now.');
    } finally {
      setIsSearchingAffil(false);
    }
  };

  // Add single publication from search results to repository
  const addPublication = (pub) => {
    setPublications((prev) => {
      if (prev.some((item) => item.id === pub.id || (pub.doi && item.doi === pub.doi))) {
        return prev;
      }
      return [pub, ...prev];
    });
  };

  // Add all fetched results
  const addAllResults = () => {
    setPublications((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const existingDois = new Set(prev.filter((p) => p.doi).map((p) => p.doi));
      const newItems = affiliationResults.filter(
        (r) => !existingIds.has(r.id) && (!r.doi || !existingDois.has(r.doi))
      );
      return [...newItems, ...prev];
    });
  };

  const removePublication = (id) => {
    setPublications((prev) => prev.filter((p) => p.id !== id));
  };

  // Verify DOI via Crossref REST API
  const handleVerifyDoi = async (e) => {
    e.preventDefault();
    const cleaned = doiInput.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    if (!cleaned) return;
    setIsVerifyingDoi(true);
    setDoiError('');
    setDoiResult(null);

    try {
      const res = await fetch(`${CROSSREF_BASE}/${encodeURIComponent(cleaned)}`);
      if (!res.ok) throw new Error('DOI not found in Crossref database.');
      const json = await res.json();
      const msg = json.message;

      const authors = (msg.author || [])
        .map((a) => `${a.given || ''} ${a.family || ''}`.trim())
        .filter(Boolean)
        .join(', ');

      const pub = {
        id: `crossref-${cleaned}`,
        title: Array.isArray(msg.title) ? msg.title[0] : msg.title || 'Untitled',
        authors: authors || 'Unknown Author',
        journal: Array.isArray(msg['container-title'])
          ? msg['container-title'][0]
          : msg['container-title'] || 'Unknown Source',
        issn: Array.isArray(msg.ISSN) ? msg.ISSN[0] : 'N/A',
        year:
          msg.published?.['date-parts']?.[0]?.[0] ||
          msg['published-print']?.['date-parts']?.[0]?.[0] ||
          msg['published-online']?.['date-parts']?.[0]?.[0] ||
          'N/A',
        doi: cleaned,
        citations: msg['is-referenced-by-count'] || 0,
        type: msg.type || 'journal-article',
        openAccess: false,
        sourceApi: 'Crossref',
      };

      setDoiResult(pub);
    } catch (err) {
      setDoiError(err.message || 'Failed to verify DOI.');
    } finally {
      setIsVerifyingDoi(false);
    }
  };

  // Export CSV for NAAC / NIRF / AACSB / Records
  const exportToCSV = () => {
    if (publications.length === 0) return;
    const headers = ['Title', 'Authors', 'Journal / Source', 'ISSN', 'Year', 'DOI', 'Citations', 'Type', 'Verified Via'];
    const rows = publications.map((p) => [
      `"${(p.title || '').replace(/"/g, '""')}"`,
      `"${(p.authors || '').replace(/"/g, '""')}"`,
      `"${(p.journal || '').replace(/"/g, '""')}"`,
      `"${p.issn || ''}"`,
      p.year,
      `"${p.doi || ''}"`,
      p.citations,
      `"${p.type || ''}"`,
      `"${p.sourceApi || ''}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `IBS_Hyderabad_Research_Tracker_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Derived analytics
  const stats = useMemo(() => {
    const total = publications.length;
    const totalCitations = publications.reduce((sum, p) => sum + (Number(p.citations) || 0), 0);
    const verifiedDois = publications.filter((p) => Boolean(p.doi)).length;

    // Calculate H-index
    const sortedCites = publications
      .map((p) => Number(p.citations) || 0)
      .sort((a, b) => b - a);
    let hIndex = 0;
    for (let i = 0; i < sortedCites.length; i++) {
      if (sortedCites[i] >= i + 1) hIndex = i + 1;
      else break;
    }

    // By Year chart
    const yearMap = {};
    publications.forEach((p) => {
      if (p.year && p.year !== 'N/A') {
        yearMap[p.year] = (yearMap[p.year] || 0) + 1;
      }
    });
    const byYear = Object.entries(yearMap)
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => Number(a.year) - Number(b.year));

    // By Type chart
    const typeMap = {};
    publications.forEach((p) => {
      const t = p.type || 'article';
      typeMap[t] = (typeMap[t] || 0) + 1;
    });
    const byType = Object.entries(typeMap).map(([name, value]) => ({ name, value }));

    return { total, totalCitations, verifiedDois, hIndex, byYear, byType };
  }, [publications]);

  const availableYears = useMemo(() => {
    const yrs = Array.from(new Set(publications.map((p) => String(p.year)).filter((y) => y !== 'N/A')));
    return yrs.sort((a, b) => Number(b) - Number(a));
  }, [publications]);

  const filteredPublications = useMemo(() => {
    return publications.filter((p) => {
      const matchesYear = yearFilter === 'ALL' || String(p.year) === yearFilter;
      const q = searchFilter.toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.authors.toLowerCase().includes(q) ||
        p.journal.toLowerCase().includes(q) ||
        (p.doi && p.doi.toLowerCase().includes(q));
      return matchesYear && matchesSearch;
    });
  }, [publications, searchFilter, yearFilter]);

  const isAlreadyAdded = (pub) =>
    publications.some((item) => item.id === pub.id || (pub.doi && item.doi === pub.doi));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white shadow">
              RT
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight tracking-tight">Research Tracker</h1>
              <p className="text-xs text-slate-400">IBS Hyderabad, IFHE University</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs bg-slate-800 text-emerald-400 px-3 py-1 rounded-full border border-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live OpenAlex & Crossref API
            </span>
            <button
              onClick={exportToCSV}
              disabled={publications.length === 0}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-3.5 py-2 rounded-lg transition"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV ({publications.length})
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex overflow-x-auto gap-1 py-2">
          {[
            { id: 'affiliation', label: 'Affiliation Finder', icon: Building2 },
            { id: 'doi', label: 'DOI Verifier', icon: CheckCircle2 },
            { id: 'publications', label: `Tracked Papers (${publications.length})`, icon: BookOpen },
            { id: 'dashboard', label: 'Analytics Dashboard', icon: BarChart3 },
            { id: 'accreditation', label: 'NAAC / NIRF Export', icon: Award },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        {/* TAB 1: AFFILIATION FINDER */}
        {activeTab === 'affiliation' && (
          <div className="space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-blue-600" />
                    IBS Hyderabad / IFHE Affiliation Finder
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Automatically discover real faculty publications, DOIs, journals, and citation counts using OpenAlex affiliation records — no manual entry or employee IDs required.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={affiliationQuery}
                    onChange={(e) => setAffiliationQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAffiliationSearch()}
                    placeholder="Enter institution affiliation (e.g., IBS Hyderabad, IFHE University)..."
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  onClick={() => handleAffiliationSearch()}
                  disabled={isSearchingAffil}
                  className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition disabled:opacity-60"
                >
                  {isSearchingAffil ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Globe className="w-4 h-4" />
                  )}
                  {isSearchingAffil ? 'Searching...' : 'Fetch Publications'}
                </button>
              </div>

              <div className="flex flex-wrap gap-2 mt-3">
                {['IBS Hyderabad', 'ICFAI Business School Hyderabad', 'IFHE Hyderabad'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => {
                      setAffiliationQuery(preset);
                      handleAffiliationSearch(preset);
                    }}
                    className="text-xs px-3 py-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                  >
                    Quick search: {preset}
                  </button>
                ))}
              </div>

              {affilError && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {affilError}
                </div>
              )}
            </div>

            {affiliationResults.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
                  <div>
                    <h3 className="font-semibold text-slate-900">
                      Found {affiliationResults.length} Live Publications
                    </h3>
                    <p className="text-xs text-slate-500">
                      Select individual papers or add all to your IBS Hyderabad tracker.
                    </p>
                  </div>
                  <button
                    onClick={addAllResults}
                    className="inline-flex items-center gap-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-lg transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Import All to Tracker
                  </button>
                </div>

                <div className="divide-y divide-slate-200">
                  {affiliationResults.map((pub) => {
                    const added = isAlreadyAdded(pub);
                    return (
                      <div key={pub.id} className="p-5 hover:bg-slate-50 transition flex flex-col md:flex-row md:items-start justify-between gap-4">
                        <div className="space-y-1.5 flex-1">
                          <h4 className="font-semibold text-slate-900 leading-snug">{pub.title}</h4>
                          <p className="text-sm text-slate-600">{pub.authors}</p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-1">
                            <span className="font-medium text-slate-700">{pub.journal}</span>
                            <span>•</span>
                            <span>{pub.year}</span>
                            <span>•</span>
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                              {pub.citations} citations
                            </span>
                            {pub.doi && (
                              <a
                                href={`https://doi.org/${pub.doi}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                              >
                                DOI <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() => addPublication(pub)}
                          disabled={added}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium shrink-0 transition ${
                            added
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                              : 'bg-white border border-slate-300 hover:bg-slate-900 hover:text-white text-slate-800'
                          }`}
                        >
                          {added ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Added
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              Add Paper
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DOI VERIFIER */}
        {activeTab === 'doi' && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <h2 className="text-xl font-bold text-slate-900 mb-1">Live DOI Verification</h2>
              <p className="text-sm text-slate-600 mb-4">
                Enter any publication DOI to verify metadata directly against the Crossref REST API and add it to your repository.
              </p>

              <form onSubmit={handleVerifyDoi} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={doiInput}
                  onChange={(e) => setDoiInput(e.target.value)}
                  placeholder="e.g., 10.1016/j.jbusres.2022.113456"
                  className="flex-1 px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={isVerifyingDoi}
                  className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition disabled:opacity-60"
                >
                  {isVerifyingDoi ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Verify DOI
                </button>
              </form>

              {doiError && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {doiError}
                </div>
              )}

              {doiResult && (
                <div className="mt-6 p-5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full mb-2">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified via Crossref
                      </span>
                      <h3 className="font-bold text-slate-900">{doiResult.title}</h3>
                      <p className="text-sm text-slate-600 mt-1">{doiResult.authors}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-slate-400 block">Journal</span>
                      <span className="font-medium text-slate-800">{doiResult.journal}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-slate-400 block">Year</span>
                      <span className="font-medium text-slate-800">{doiResult.year}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-slate-400 block">Citations</span>
                      <span className="font-medium text-slate-800">{doiResult.citations}</span>
                    </div>
                    <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-slate-400 block">ISSN</span>
                      <span className="font-medium text-slate-800">{doiResult.issn}</span>
                    </div>
                  </div>
                  <div className="pt-2">
                    <button
                      onClick={() => addPublication(doiResult)}
                      disabled={isAlreadyAdded(doiResult)}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-emerald-600 text-white px-4 py-2 rounded-lg text-xs font-medium transition"
                    >
                      {isAlreadyAdded(doiResult) ? 'Added to Tracker' : 'Add to Tracked Papers'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TRACKED PUBLICATIONS */}
        {activeTab === 'publications' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter by title, author, journal, or DOI..."
                  className="w-full pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Filter className="w-4 h-4 text-slate-400" />
                <select
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                >
                  <option value="ALL">All Years</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>
            </div>

            {filteredPublications.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                <BookOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <h3 className="font-semibold text-slate-800">No publications tracked yet</h3>
                <p className="text-sm text-slate-500 mt-1">
                  Use the <strong>Affiliation Finder</strong> or <strong>DOI Verifier</strong> tab to import verified IBS Hyderabad publications.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Title & Authors</th>
                      <th className="px-5 py-3.5">Journal / Source</th>
                      <th className="px-5 py-3.5">Year</th>
                      <th className="px-5 py-3.5">Citations</th>
                      <th className="px-5 py-3.5">DOI</th>
                      <th className="px-5 py-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredPublications.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-5 py-4 max-w-md">
                          <div className="font-medium text-slate-900 line-clamp-2">{p.title}</div>
                          <div className="text-xs text-slate-500 mt-1 line-clamp-1">{p.authors}</div>
                        </td>
                        <td className="px-5 py-4 text-slate-700">{p.journal}</td>
                        <td className="px-5 py-4 text-slate-700">{p.year}</td>
                        <td className="px-5 py-4 font-semibold text-blue-700">{p.citations}</td>
                        <td className="px-5 py-4 text-xs">
                          {p.doi ? (
                            <a
                              href={`https://doi.org/${p.doi}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 hover:underline inline-flex items-center gap-1"
                            >
                              Link <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">N/A</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <button
                            onClick={() => removePublication(p.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded transition"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total Tracked Papers', value: stats.total, icon: FileText, color: 'text-blue-600 bg-blue-50' },
                { label: 'Total Citations', value: stats.totalCitations, icon: Award, color: 'text-emerald-600 bg-emerald-50' },
                { label: 'Calculated H-Index', value: stats.hIndex, icon: BarChart3, color: 'text-purple-600 bg-purple-50' },
                { label: 'DOI-Verified Papers', value: stats.verifiedDois, icon: CheckCircle2, color: 'text-amber-600 bg-amber-50' },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${card.color}`}>
                      <Icon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">{card.label}</p>
                      <p className="text-2xl font-bold text-slate-900">{card.value}</p>
                    </div>
                  </div>
                );
              })}
            </div>

            {publications.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
                Import publications from the <strong>Affiliation Finder</strong> tab to populate live charts.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="font-semibold text-slate-900 mb-4">Publications by Year</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stats.byYear}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="year" fontSize={12} />
                        <YAxis allowDecimals={false} fontSize={12} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#1e3a8a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="font-semibold text-slate-900 mb-4">Output by Document Type</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.byType}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label
                        >
                          {stats.byType.map((entry, idx) => (
                            <Cell key={`cell-${idx}`} fill={COLORS[idx % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: ACCREDITATION EXPORT */}
        {activeTab === 'accreditation' && (
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm max-w-3xl mx-auto space-y-5">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Accreditation & Ranking Export</h2>
              <p className="text-sm text-slate-600 mt-1">
                Export your verified IBS Hyderabad publication records in a clean CSV format ready for NAAC, NBA, NIRF, or AACSB reporting sheets.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">Papers Ready</div>
                <div className="text-2xl font-bold text-blue-700 mt-1">{stats.total}</div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">Verified DOIs</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.verifiedDois}</div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">Total Citations</div>
                <div className="text-2xl font-bold text-purple-700 mt-1">{stats.totalCitations}</div>
              </div>
            </div>
            <button
              onClick={exportToCSV}
              disabled={publications.length === 0}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition"
            >
              <Download className="w-4 h-4" />
              Download Audit-Ready CSV Report
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
