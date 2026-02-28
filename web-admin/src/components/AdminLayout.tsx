'use client';

import Link from 'next/link';
import React, { useState, useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/utils/api';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<any>(null);
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [accountDropdownOpen, setAccountDropdownOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any>(null);
    const [searchLoading, setSearchLoading] = useState(false);
    const [notifications, setNotifications] = useState<any[]>([]);
    const pathname = usePathname();
    const router = useRouter();
    const accountDropdownRef = useRef<HTMLDivElement>(null);
    const notifRef = useRef<HTMLDivElement>(null);
    const searchRef = useRef<HTMLDivElement>(null);
    const searchTimeoutRef = useRef<any>(null);

    useEffect(() => {
        const userData = localStorage.getItem('user');
        if (userData) {
            setUser(JSON.parse(userData));
        }
        // Load recent notifications (last 5 unread orders)
        fetchNotifications();
    }, []);

    // Close dropdowns when clicking outside
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (accountDropdownRef.current && !accountDropdownRef.current.contains(e.target as Node)) {
                setAccountDropdownOpen(false);
            }
            if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
                setNotifOpen(false);
            }
            if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
                setSearchResults(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const fetchNotifications = async () => {
        try {
            const data = await api.get('/orders?status=PENDING&limit=5');
            const orders = Array.isArray(data) ? data : [];
            setNotifications(orders.map((o: any) => ({
                id: o.id,
                text: `New order #${o.id} — ${parseFloat(o.total_amount).toLocaleString()} DZD`,
                href: '/admin/orders',
                time: new Date(o.created_at).toLocaleDateString(),
            })));
        } catch {
            // Fail silently for notifications
        }
    };

    const handleSearch = (q: string) => {
        setSearchQuery(q);
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        if (!q.trim()) { setSearchResults(null); return; }

        searchTimeoutRef.current = setTimeout(async () => {
            setSearchLoading(true);
            try {
                const data = await api.get(`/search?q=${encodeURIComponent(q)}&limit=5`);
                setSearchResults(data);
            } catch {
                setSearchResults(null);
            } finally {
                setSearchLoading(false);
            }
        }, 400);
    };

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('store');
        router.push('/');
    };

    const menuItems = [
        { name: 'Dashboard', href: '/admin', icon: '📊' },
        { name: 'Analytics', href: '/admin/analytics', icon: '📈' },
        { name: 'Stores', href: '/admin/stores', icon: '🏪' },
        { name: 'Products', href: '/admin/products', icon: '📦' },
        { name: 'Orders', href: '/admin/orders', icon: '🛒' },
        { name: 'Drivers', href: '/admin/drivers', icon: '🚗' },
        { name: 'Commissions', href: '/admin/commissions', icon: '💰' },
        { name: 'Coupons', href: '/admin/coupons', icon: '🏷️' },
        { name: 'Users', href: '/admin/users', icon: '👥' },
    ];

    const isActive = (href: string) => {
        if (href === '/admin') return pathname === '/admin';
        return pathname.startsWith(href);
    };

    return (
        <div className="flex h-screen bg-gray-50">
            {/* Mobile Overlay */}
            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-30 md:hidden"
                    onClick={() => setSidebarOpen(false)}
                    aria-hidden="true"
                />
            )}

            {/* Sidebar */}
            <aside
                className={`bg-gray-900 text-white flex flex-col fixed h-full z-40 transition-transform duration-300 ease-in-out
                    ${sidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full md:translate-x-0 md:w-20'}`}
                role="navigation"
                aria-label="Admin sidebar"
            >
                <div className="p-5 border-b border-gray-700/50 flex items-center justify-between">
                    <div className={`${!sidebarOpen && 'md:hidden'}`}>
                        <h1 className="text-lg font-bold bg-gradient-to-r from-teal-400 to-emerald-400 bg-clip-text text-transparent">
                            My Word Admin
                        </h1>
                        <p className="text-gray-500 text-xs mt-0.5">{user?.name || 'Management Dashboard'}</p>
                    </div>
                    <button
                        onClick={() => setSidebarOpen(!sidebarOpen)}
                        className="p-1.5 rounded-lg hover:bg-gray-800 transition-colors text-gray-400 hidden md:flex"
                        aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
                    >
                        {sidebarOpen ? '◀' : '▶'}
                    </button>
                </div>

                <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                    {menuItems.map((item) => {
                        const active = isActive(item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`flex items-center px-3 py-2.5 rounded-lg transition-all duration-150 group
                                    ${active
                                        ? 'bg-teal-600/20 text-teal-400 font-medium shadow-sm shadow-teal-900/20'
                                        : 'text-gray-400 hover:bg-gray-800/60 hover:text-gray-200'
                                    }`}
                                aria-current={active ? 'page' : undefined}
                            >
                                <span className={`text-lg ${active ? 'scale-110' : 'group-hover:scale-105'} transition-transform`}>
                                    {item.icon}
                                </span>
                                <span className={`ml-3 text-sm ${!sidebarOpen && 'md:hidden'}`}>{item.name}</span>
                                {active && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-teal-400" />}
                            </Link>
                        );
                    })}
                </nav>

                <div className="p-3 border-t border-gray-800/50">
                    <button
                        onClick={handleLogout}
                        className="flex items-center w-full px-3 py-2.5 rounded-lg text-red-400 hover:bg-red-900/30 transition-colors"
                        aria-label="Logout"
                    >
                        <span className="text-lg">🚪</span>
                        <span className={`ml-3 text-sm ${!sidebarOpen && 'md:hidden'}`}>Logout</span>
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className={`flex-1 overflow-auto transition-all duration-300 ${sidebarOpen ? 'md:ml-64' : 'md:ml-20'}`}>
                {/* Header */}
                <header className="bg-white/80 backdrop-blur-sm border-b border-gray-200/60 px-4 py-3 flex items-center gap-3 sticky top-0 z-20">
                    {/* Mobile Sidebar Toggle */}
                    <button
                        onClick={() => setSidebarOpen(!sidebarOpen)}
                        className="p-2 hover:bg-gray-100 rounded-lg transition-colors md:hidden flex-shrink-0"
                        aria-label="Toggle sidebar"
                    >
                        <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                    </button>

                    {/* Search Bar */}
                    <div ref={searchRef} className="relative flex-1 max-w-md">
                        <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                        </div>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => handleSearch(e.target.value)}
                            placeholder="Search stores, products, orders..."
                            className="w-full pl-9 pr-4 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-400 transition-all"
                        />
                        {/* Search Results Dropdown */}
                        {searchQuery && (
                            <div className="absolute top-full mt-1 left-0 right-0 bg-white rounded-lg shadow-lg border border-gray-200 z-50 max-h-72 overflow-y-auto">
                                {searchLoading ? (
                                    <div className="p-3 text-sm text-gray-500 text-center">Searching...</div>
                                ) : searchResults ? (
                                    <div className="py-1">
                                        {searchResults.stores?.length > 0 && (
                                            <div>
                                                <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Stores</p>
                                                {searchResults.stores.map((s: any) => (
                                                    <Link key={s.id} href="/admin/stores" onClick={() => { setSearchQuery(''); setSearchResults(null); }}
                                                        className="flex items-center px-3 py-2 hover:bg-gray-50 text-sm text-gray-700">
                                                        <span className="mr-2">🏪</span>{s.name}
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                        {searchResults.products?.length > 0 && (
                                            <div>
                                                <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Products</p>
                                                {searchResults.products.map((p: any) => (
                                                    <Link key={p.id} href="/admin/products" onClick={() => { setSearchQuery(''); setSearchResults(null); }}
                                                        className="flex items-center px-3 py-2 hover:bg-gray-50 text-sm text-gray-700">
                                                        <span className="mr-2">📦</span>{p.name}
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                        {searchResults.orders?.length > 0 && (
                                            <div>
                                                <p className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wide">Orders</p>
                                                {searchResults.orders.map((o: any) => (
                                                    <Link key={o.id} href="/admin/orders" onClick={() => { setSearchQuery(''); setSearchResults(null); }}
                                                        className="flex items-center px-3 py-2 hover:bg-gray-50 text-sm text-gray-700">
                                                        <span className="mr-2">🛒</span>Order #{o.id}
                                                    </Link>
                                                ))}
                                            </div>
                                        )}
                                        {!searchResults.stores?.length && !searchResults.products?.length && !searchResults.orders?.length && (
                                            <div className="p-3 text-sm text-gray-500 text-center">No results found</div>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center space-x-2 ml-auto flex-shrink-0">
                        {/* Notifications Bell */}
                        <div ref={notifRef} className="relative">
                            <button
                                onClick={() => setNotifOpen(!notifOpen)}
                                className="p-2 hover:bg-gray-100 rounded-lg transition-colors relative"
                                aria-label="Notifications"
                            >
                                <span className="text-lg">🔔</span>
                                {notifications.length > 0 && (
                                    <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full" />
                                )}
                            </button>
                            {notifOpen && (
                                <div className="absolute right-0 mt-1 w-72 bg-white rounded-lg shadow-lg border border-gray-200 z-50">
                                    <div className="px-3 py-2 border-b border-gray-100">
                                        <p className="text-sm font-semibold text-gray-700">Recent Pending Orders</p>
                                    </div>
                                    <div className="max-h-60 overflow-y-auto">
                                        {notifications.length === 0 ? (
                                            <p className="px-3 py-4 text-sm text-gray-500 text-center">No pending orders</p>
                                        ) : (
                                            notifications.map(n => (
                                                <Link key={n.id} href={n.href} onClick={() => setNotifOpen(false)}
                                                    className="flex flex-col px-3 py-2.5 hover:bg-gray-50 border-b border-gray-50 last:border-0">
                                                    <span className="text-sm text-gray-700">{n.text}</span>
                                                    <span className="text-xs text-gray-400 mt-0.5">{n.time}</span>
                                                </Link>
                                            ))
                                        )}
                                    </div>
                                    <div className="px-3 py-2 border-t border-gray-100">
                                        <Link href="/admin/orders" onClick={() => setNotifOpen(false)}
                                            className="text-xs text-teal-600 font-medium hover:text-teal-500">
                                            View all orders →
                                        </Link>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Account Dropdown */}
                        <div ref={accountDropdownRef} className="relative">
                            <button
                                onClick={() => setAccountDropdownOpen(!accountDropdownOpen)}
                                className="flex items-center space-x-2 pl-3 border-l border-gray-200 hover:bg-gray-50 rounded-lg px-2 py-1 transition-colors"
                                aria-label="Account menu"
                                aria-expanded={accountDropdownOpen}
                            >
                                <div className="w-8 h-8 bg-gradient-to-br from-teal-500 to-emerald-500 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm">
                                    {user?.name?.charAt(0)?.toUpperCase() || 'A'}
                                </div>
                                <span className="text-sm font-medium text-gray-700 hidden sm:inline">{user?.name || 'Admin'}</span>
                                <svg className={`w-3 h-3 text-gray-400 transition-transform ${accountDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                            {accountDropdownOpen && (
                                <div className="absolute right-0 mt-1 w-48 bg-white rounded-lg shadow-lg border border-gray-200 z-50 py-1">
                                    <div className="px-3 py-2 border-b border-gray-100">
                                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Signed in as</p>
                                        <p className="text-sm font-medium text-gray-800 truncate mt-0.5">{user?.email || user?.name}</p>
                                    </div>
                                    <button onClick={() => { setAccountDropdownOpen(false); router.push('/admin/users'); }}
                                        className="flex items-center w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors">
                                        <span className="mr-2">⚙️</span> Profile Settings
                                    </button>
                                    <hr className="my-1 border-gray-100" />
                                    <button onClick={handleLogout}
                                        className="flex items-center w-full px-3 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors">
                                        <span className="mr-2">🚪</span> Logout
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Page Content */}
                <div className="p-4 md:p-6 animate-fade-in">
                    {children}
                </div>
            </main>
        </div>
    );
}
