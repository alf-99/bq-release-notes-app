/**
 * BigQuery Release Notes Explorer - Client Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const btnRefresh = document.getElementById('btn-refresh');
    const refreshSpinner = document.getElementById('refresh-spinner');
    const lastUpdatedText = document.getElementById('last-updated-text');
    const feedContainer = document.getElementById('feed-container');
    const feedStats = document.getElementById('feed-stats');
    const feedSearch = document.getElementById('feed-search');
    const filterChips = document.querySelectorAll('.filter-chip');
    
    // States
    const loadingState = document.getElementById('loading-state');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const btnRetry = document.getElementById('btn-retry');
    const emptyState = document.getElementById('empty-state');
    
    // Composer Elements
    const composerCard = document.getElementById('composer-card');
    const composerEmpty = document.getElementById('composer-empty-state');
    const composerActive = document.getElementById('composer-active-state');
    const btnClearSelection = document.getElementById('btn-clear-selection');
    const tweetTextarea = document.getElementById('tweet-textarea');
    const previewTypeBadge = document.getElementById('preview-type-badge');
    const previewDate = document.getElementById('preview-date');
    const charCountText = document.getElementById('char-count-text');
    const charProgressCircle = document.getElementById('char-progress-circle');
    const btnCopyTweet = document.getElementById('btn-copy-tweet');
    const copyIcon = document.getElementById('copy-icon');
    const copyBtnText = document.getElementById('copy-btn-text');
    const btnPublishTweet = document.getElementById('btn-publish-tweet');
    
    // Composer Context Details
    const detailDate = document.getElementById('detail-date');
    const detailType = document.getElementById('detail-type');
    const detailLink = document.getElementById('detail-link');

    // Application State Variables
    let updatesData = [];
    let selectedUpdate = null;
    let activeFilter = 'all';
    let searchQuery = '';

    // Calculate character length according to Twitter rules (where any URL counts as exactly 23 characters)
    function getTwitterLength(text) {
        const urlRegex = /https?:\/\/[^\s]+/g;
        let length = text.length;
        const matches = text.match(urlRegex);
        if (matches) {
            for (const match of matches) {
                length = length - match.length + 23;
            }
        }
        return length;
    }

    // Circular Progress Ring Settings
    const CIRCUMFERENCE = 88; // 2 * pi * r (r=14)
    charProgressCircle.style.strokeDasharray = `${CIRCUMFERENCE} ${CIRCUMFERENCE}`;
    charProgressCircle.style.strokeDashoffset = CIRCUMFERENCE;

    // Toast element generator
    function showToast(message, iconClass = 'fa-solid fa-circle-check') {
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerHTML = `<i class="${iconClass}"></i><span>${message}</span>`;
        document.body.appendChild(toast);
        
        // Trigger reflow to animate
        toast.offsetHeight;
        toast.classList.add('show');
        
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                toast.remove();
            }, 400);
        }, 3000);
    }

    // Fetch Release Notes
    async function loadReleaseNotes(forceRefresh = false) {
        // Show Loading State
        setLoading(true);
        if (forceRefresh) {
            refreshSpinner.classList.add('spinning');
            btnRefresh.disabled = true;
        }

        try {
            const response = await fetch(`/api/updates?refresh=${forceRefresh}`);
            const data = await response.json();
            
            if (data.error && !forceRefresh) {
                // If there's an error and it's not a manual refresh, display error state
                showError(data.error);
                return;
            } else if (data.error && forceRefresh) {
                showToast(`Refresh error: ${data.error}`, 'fa-solid fa-triangle-exclamation');
            }

            updatesData = data.updates || [];
            
            // Format & update time badge
            if (data.last_updated) {
                const updateDate = new Date(data.last_updated * 1000);
                lastUpdatedText.textContent = `Feed updated at ${updateDate.toLocaleTimeString()}`;
            } else {
                lastUpdatedText.textContent = 'Feed updated just now';
            }

            renderFeed();
            
            if (forceRefresh && !data.error) {
                showToast('Release notes successfully updated!');
            }
        } catch (err) {
            console.error(err);
            if (updatesData.length === 0) {
                showError('Could not reach the server application.');
            } else {
                showToast('Failed to contact server. Showing cached data.', 'fa-solid fa-triangle-exclamation');
            }
        } finally {
            setLoading(false);
            refreshSpinner.classList.remove('spinning');
            btnRefresh.disabled = false;
        }
    }

    // Loading State Helper
    function setLoading(isLoading) {
        if (isLoading) {
            loadingState.classList.remove('hidden');
            emptyState.classList.add('hidden');
            errorState.classList.add('hidden');
            // Keep existing cards but reduce opacity during loading
            const cards = feedContainer.querySelectorAll('.release-card');
            cards.forEach(c => c.style.opacity = '0.4');
        } else {
            loadingState.classList.add('hidden');
        }
    }

    // Error State Helper
    function showError(msg) {
        errorState.classList.remove('hidden');
        errorMessage.textContent = msg;
        feedContainer.querySelectorAll('.release-card').forEach(c => c.remove());
        feedStats.textContent = '0 updates';
    }

    // Categorize updates helper for types
    function getNormalizedType(type) {
        const t = type.toLowerCase();
        if (t.includes('feature')) return 'feature';
        if (t.includes('change')) return 'change';
        if (t.includes('fix')) return 'fix';
        if (t.includes('deprecation') || t.includes('breaking')) return 'deprecation';
        return 'other';
    }

    // Render cards to container
    function renderFeed() {
        // Clear all previous cards (excluding state screens)
        const cards = feedContainer.querySelectorAll('.release-card');
        cards.forEach(c => c.remove());

        // Apply filters & search
        const filtered = updatesData.filter(update => {
            const cardType = getNormalizedType(update.type);
            const matchesFilter = activeFilter === 'all' || 
                cardType === activeFilter ||
                (activeFilter === 'other' && cardType === 'deprecation');
            
            const normalizedQuery = searchQuery.toLowerCase();
            const matchesSearch = searchQuery === '' || 
                update.date.toLowerCase().includes(normalizedQuery) ||
                update.type.toLowerCase().includes(normalizedQuery) ||
                update.plain_text.toLowerCase().includes(normalizedQuery);
                
            return matchesFilter && matchesSearch;
        });

        // Update Stats
        feedStats.textContent = `Showing ${filtered.length} of ${updatesData.length} updates`;

        if (filtered.length === 0) {
            emptyState.classList.remove('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');

        // Dynamically create cards
        filtered.forEach((update, idx) => {
            const cardType = getNormalizedType(update.type);
            const card = document.createElement('div');
            card.className = `release-card type-${cardType} ${selectedUpdate && selectedUpdate.id === update.id ? 'selected' : ''}`;
            card.dataset.id = update.id;
            card.style.animationDelay = `${Math.min(idx * 0.05, 0.6)}s`;

            card.innerHTML = `
                <div class="card-header">
                    <div class="card-meta-left">
                        <span class="type-badge">${update.type}</span>
                        <span class="card-date"><i class="fa-regular fa-calendar"></i> ${update.date}</span>
                    </div>
                    <div class="card-actions-quick">
                        <button class="btn-card-action action-tweet" title="Tweet this update" data-id="${update.id}">
                            <i class="fa-brands fa-x-twitter"></i>
                        </button>
                        <a href="${update.link}" target="_blank" class="btn-card-action" title="View official reference" onclick="event.stopPropagation();">
                            <i class="fa-solid fa-arrow-up-right-from-square"></i>
                        </a>
                    </div>
                </div>
                <div class="card-content">
                    ${update.content}
                </div>
            `;

            // Click Handler to select card
            card.addEventListener('click', () => selectUpdateCard(update));

            // Select quick tweet button handler
            const tweetBtn = card.querySelector('.action-tweet');
            tweetBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectUpdateCard(update);
                tweetTextarea.focus();
                // Smooth scroll to composer on small screens
                if (window.innerWidth <= 1100) {
                    composerCard.scrollIntoView({ behavior: 'smooth' });
                }
            });

            feedContainer.appendChild(card);
        });
    }

    // Select Update Card
    function selectUpdateCard(update) {
        selectedUpdate = update;
        
        // Remove active highlights and add to current
        document.querySelectorAll('.release-card').forEach(c => {
            if (c.dataset.id === update.id) {
                c.classList.add('selected');
            } else {
                c.classList.remove('selected');
            }
        });

        // Set up Composer Details
        composerCard.classList.add('has-selection');
        composerEmpty.classList.add('hidden');
        composerActive.classList.remove('hidden');

        previewTypeBadge.textContent = update.type;
        previewTypeBadge.className = `source-tag type-${getNormalizedType(update.type)}`;
        previewDate.textContent = update.date;

        detailDate.textContent = update.date;
        detailType.textContent = update.type;
        detailLink.href = update.link;

        // Populate text-area with precompiled tweet text
        tweetTextarea.value = update.tweet_text;
        updateCharCounter();
    }

    // Clear Selection
    function clearSelection() {
        selectedUpdate = null;
        document.querySelectorAll('.release-card').forEach(c => c.classList.remove('selected'));
        composerCard.classList.remove('has-selection');
        composerActive.classList.add('hidden');
        composerEmpty.classList.remove('hidden');
    }

    // Update Tweet Character Counter
    function updateCharCounter() {
        const text = tweetTextarea.value;
        const length = getTwitterLength(text);
        
        // Update text readout
        charCountText.textContent = `${length}/280`;

        // Calculate progress percentage
        const percentage = Math.min(length / 280, 1);
        const offset = CIRCUMFERENCE - (percentage * CIRCUMFERENCE);
        charProgressCircle.style.strokeDashoffset = offset;

        // Handle states based on limit
        if (length === 0) {
            charProgressCircle.style.stroke = '#374151'; // standard dark gray
            btnPublishTweet.disabled = true;
            btnPublishTweet.style.opacity = '0.5';
        } else if (length > 280) {
            charProgressCircle.style.stroke = '#ef4444'; // Red limit alert
            btnPublishTweet.disabled = true;
            btnPublishTweet.style.opacity = '0.5';
            charCountText.style.color = '#ef4444';
        } else if (length >= 240) {
            charProgressCircle.style.stroke = '#f59e0b'; // Amber warning
            btnPublishTweet.disabled = false;
            btnPublishTweet.style.opacity = '1';
            charCountText.style.color = '#f59e0b';
        } else {
            charProgressCircle.style.stroke = '#00d2ff'; // Cool Cyan safe zone
            btnPublishTweet.disabled = false;
            btnPublishTweet.style.opacity = '1';
            charCountText.style.color = 'var(--text-secondary)';
        }
    }

    // Event Listeners
    btnRefresh.addEventListener('click', () => loadReleaseNotes(true));
    btnRetry.addEventListener('click', () => loadReleaseNotes(true));
    btnClearSelection.addEventListener('click', clearSelection);
    tweetTextarea.addEventListener('input', updateCharCounter);

    // Filter Chip Clicks
    filterChips.forEach(chip => {
        chip.addEventListener('click', () => {
            filterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            activeFilter = chip.dataset.type;
            renderFeed();
        });
    });

    // Search input Handler (Debounced search input)
    let searchTimeout;
    feedSearch.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            searchQuery = e.target.value;
            renderFeed();
        }, 150);
    });

    // Copy Tweet button
    btnCopyTweet.addEventListener('click', async () => {
        const text = tweetTextarea.value;
        if (!text) return;

        try {
            await navigator.clipboard.writeText(text);
            
            // Visual success state
            copyIcon.className = 'fa-solid fa-check';
            copyIcon.style.color = '#10b981';
            copyBtnText.textContent = 'Copied!';
            showToast('Tweet copied to clipboard!');

            setTimeout(() => {
                copyIcon.className = 'fa-regular fa-copy';
                copyIcon.style.color = '';
                copyBtnText.textContent = 'Copy';
            }, 2000);
        } catch (err) {
            console.error('Failed to copy text: ', err);
            showToast('Failed to copy to clipboard', 'fa-solid fa-circle-xmark');
        }
    });

    // Publish to X/Twitter Button
    btnPublishTweet.addEventListener('click', () => {
        const text = tweetTextarea.value;
        if (!text || getTwitterLength(text) > 280) return;

        const xUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(xUrl, '_blank', 'width=550,height=420,referrerpolicy=no-referrer');
        showToast('Redirected to X Web Intent!', 'fa-brands fa-x-twitter');
    });

    // Initialize Page on load
    loadReleaseNotes(false);
});
