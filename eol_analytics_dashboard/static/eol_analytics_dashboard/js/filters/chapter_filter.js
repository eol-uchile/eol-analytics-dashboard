/*
 * Reusable filters by chapter (section) and sequential (subsection) for the dashboard tabs.
 * It works on the raw data that comes from the view, before it is parsed by the charts, so every
 * chart keeps its own parser. Two data shapes are accepted (as arrays or as dicts keyed "1", "2.1"...):
 *
 *   { "chapters": [ { "chapter_name", "chapter_number", "sequentials": [ { "sequential_id",
 *                     "sequential_name", "sequential_number", ... } ] } ] }
 *   { "chapters": { "1": { "chapter_name", "sequentials": { "1.1": { ... } } } } }
 *
 * A chapter is identified by its chapter_name (all the sources of a tab share it). A sequential is
 * identified by sequential_id, or by sequential_name when there is no id.
 *
 *   EOLFilters.byChapter(data, chapterName)       -> copy of data with only that chapter
 *   EOLFilters.bySequential(data, sequentialKey)  -> copy of data with only that sequential
 *   EOLFilters.chapterOptions([data, ...])        -> [{ value, label }] ordered chapters
 *   EOLFilters.sequentialOptions([data, ...], chapterName) -> [{ value, label }] (all chapters when empty)
 *   EOLFilters.fillSelect(select, options, allLabel, value)
 *
 * An empty filter value means "all": the data is returned as it is.
 * The styles are in css/eol_filters.css (it must be loaded by the page, see headextra).
 */
(function (window, document) {
    'use strict';

    /* ---------- data helpers ---------- */

    function parse(data) {
        if (typeof data === 'string') {
            try { return JSON.parse(data); } catch (error) { return null; }
        }
        return data || null;
    }

    // "3.10.2" -> [3, 10, 2] (a text sort would put "3.10" before "3.2")
    function keyPath(key) {
        return String(key).split('.').map(function (part) { return Number(part); });
    }

    function comparePaths(a, b) {
        var pa = keyPath(a);
        var pb = keyPath(b);
        for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
            var diff = (pa[i] === undefined ? -1 : pa[i]) - (pb[i] === undefined ? -1 : pb[i]);
            if (diff) { return diff; }
        }
        return 0;
    }

    // Array or dict -> ordered [{ key, value }]. The number field (e.g. chapter_number) wins when present.
    function entries(collection, numberField) {
        var list;
        if (Array.isArray(collection)) {
            list = collection.map(function (value, index) { return { key: String(index), value: value, index: index }; });
        } else if (collection && typeof collection === 'object') {
            list = Object.keys(collection).sort(comparePaths).map(function (key, index) {
                return { key: key, value: collection[key], index: index };
            });
        } else {
            return [];
        }
        return list.sort(function (a, b) {
            var na = Number(a.value && a.value[numberField]);
            var nb = Number(b.value && b.value[numberField]);
            if (isFinite(na) && isFinite(nb) && na !== nb) { return na - nb; }
            return a.index - b.index;
        });
    }

    // Keeps the shape of the collection (array stays array, dict stays dict).
    function filterCollection(collection, keep) {
        if (Array.isArray(collection)) { return collection.filter(keep); }
        var result = {};
        Object.keys(collection || {}).forEach(function (key) {
            if (keep(collection[key])) { result[key] = collection[key]; }
        });
        return result;
    }

    function sequentialKey(sequential) {
        var id = sequential.sequential_id;
        return String(id !== undefined && id !== null && id !== '' ? id : sequential.sequential_name);
    }

    function byChapter(data, chapterName) {
        data = parse(data);
        if (!data || !chapterName || !data.chapters) { return data; }
        return Object.assign({}, data, {
            chapters: filterCollection(data.chapters, function (chapter) {
                return chapter.chapter_name === chapterName;
            })
        });
    }

    function bySequential(data, key) {
        data = parse(data);
        if (!data || !key || !data.chapters) { return data; }
        var chapters = Array.isArray(data.chapters) ? [] : {};
        entries(data.chapters, 'chapter_number').forEach(function (entry) {
            var chapter = entry.value;
            // Data without sequentials (e.g. dedication by section) is left as it is.
            if (!chapter.sequentials) { addTo(chapters, entry.key, chapter); return; }
            var kept = filterCollection(chapter.sequentials, function (sequential) {
                return sequentialKey(sequential) === key;
            });
            if (entries(kept).length) {
                addTo(chapters, entry.key, Object.assign({}, chapter, { sequentials: kept }));
            }
        });
        return Object.assign({}, data, { chapters: chapters });
    }

    function addTo(collection, key, value) {
        if (Array.isArray(collection)) { collection.push(value); } else { collection[key] = value; }
    }

    /* ---------- select options ---------- */

    function chapterOptions(sources) {
        var seen = {};
        var options = [];
        (sources || []).forEach(function (source) {
            var data = parse(source);
            if (!data || !data.chapters) { return; }
            entries(data.chapters, 'chapter_number').forEach(function (entry) {
                var name = entry.value && entry.value.chapter_name;
                if (!name || seen[name]) { return; }
                seen[name] = true;
                options.push({ value: name, label: name });
            });
        });
        return options;
    }

    function sequentialOptions(sources, chapterName) {
        var seen = {};
        var options = [];
        (sources || []).forEach(function (source) {
            var data = byChapter(source, chapterName);
            if (!data || !data.chapters) { return; }
            entries(data.chapters, 'chapter_number').forEach(function (chapterEntry) {
                entries(chapterEntry.value.sequentials, 'sequential_number').forEach(function (entry) {
                    var sequential = entry.value;
                    var key = sequentialKey(sequential);
                    if (!sequential.sequential_name || seen[key]) { return; }
                    seen[key] = true;
                    options.push({ value: key, label: sequential.sequential_name });
                });
            });
        });
        return options;
    }

    function fillSelect(select, options, allLabel, value) {
        if (!select) { return; }
        select.innerHTML = '';
        [{ value: '', label: allLabel }].concat(options).forEach(function (option) {
            var el = document.createElement('option');
            el.value = option.value;
            el.textContent = option.label;
            select.appendChild(el);
        });
        select.value = value || '';
        if (select.value !== (value || '')) { select.value = ''; }
        enhance(select).refresh();
    }

    /* ---------- custom dropdown ----------
     * The native <select> stays in the page (hidden) as the source of the value and of the "change"
     * event, so the tab scripts do not change. The visible control is a button + list, because the
     * list of a native select cannot be styled (hover, width, colors).
     */

    var uid = 0;

    function enhance(select) {
        if (select._eolDropdown) { return select._eolDropdown; }

        var id = select.id || ('eol-select-' + (++uid));
        var wrap = document.createElement('div');
        var trigger = document.createElement('button');
        var menu = document.createElement('ul');
        var active = -1;
        var typed = '';
        var typedTimer = null;
        var label = select.id ? document.querySelector('label[for="' + select.id + '"]') : null;

        wrap.className = 'eol-select';
        trigger.type = 'button';
        trigger.className = 'eol-select-btn';
        trigger.id = id + '-btn';
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-controls', id + '-list');
        if (label) {
            if (!label.id) { label.id = id + '-label'; }
            trigger.setAttribute('aria-labelledby', label.id + ' ' + trigger.id);
            label.addEventListener('click', function () { trigger.focus(); });
        }
        menu.className = 'eol-select-menu';
        menu.id = id + '-list';
        menu.setAttribute('role', 'listbox');
        menu.hidden = true;

        select.style.display = 'none';
        select.parentNode.insertBefore(wrap, select.nextSibling);
        wrap.appendChild(trigger);
        wrap.appendChild(menu);

        function isOpen() { return !menu.hidden; }

        function items() { return menu.children; }

        function setActive(index) {
            var list = items();
            if (!list.length) { return; }
            active = Math.max(0, Math.min(list.length - 1, index));
            for (var i = 0; i < list.length; i++) {
                list[i].classList.toggle('is-active', i === active);
            }
            trigger.setAttribute('aria-activedescendant', list[active].id);
            if (list[active].scrollIntoView) { list[active].scrollIntoView({ block: 'nearest' }); }
        }

        function open() {
            if (isOpen()) { return; }
            menu.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
            setActive(select.selectedIndex);
        }

        function close() {
            if (!isOpen()) { return; }
            menu.hidden = true;
            trigger.setAttribute('aria-expanded', 'false');
            trigger.removeAttribute('aria-activedescendant');
        }

        function choose(index) {
            var changed = select.selectedIndex !== index;
            select.selectedIndex = index;
            refresh();
            close();
            trigger.focus();
            if (changed) { select.dispatchEvent(new Event('change', { bubbles: true })); }
        }

        function refresh() {
            var current = select.selectedIndex;
            menu.innerHTML = '';
            Array.prototype.forEach.call(select.options, function (option, index) {
                var item = document.createElement('li');
                item.id = id + '-opt-' + index;
                item.className = 'eol-select-item';
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', index === current ? 'true' : 'false');
                item.textContent = option.textContent;
                item.title = option.textContent;
                item.addEventListener('mousemove', function () { setActive(index); });
                item.addEventListener('mousedown', function (event) { event.preventDefault(); });
                item.addEventListener('click', function () { choose(index); });
                menu.appendChild(item);
            });
            trigger.textContent = current >= 0 ? select.options[current].textContent : '';
            trigger.title = trigger.textContent;
        }

        trigger.addEventListener('click', function () { isOpen() ? close() : open(); });

        trigger.addEventListener('keydown', function (event) {
            var key = event.key;
            if (key === 'ArrowDown' || key === 'ArrowUp') {
                event.preventDefault();
                if (!isOpen()) { open(); } else { setActive(active + (key === 'ArrowDown' ? 1 : -1)); }
            } else if (key === 'Home' && isOpen()) {
                event.preventDefault(); setActive(0);
            } else if (key === 'End' && isOpen()) {
                event.preventDefault(); setActive(items().length - 1);
            } else if (key === 'Enter' || key === ' ') {
                event.preventDefault();
                if (isOpen()) { choose(active); } else { open(); }
            } else if (key === 'Escape') {
                if (isOpen()) { event.preventDefault(); close(); }
            } else if (key === 'Tab') {
                close();
            } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
                // Type-ahead: jumps to the first option that starts with the typed letters.
                typed += key.toLowerCase();
                clearTimeout(typedTimer);
                typedTimer = setTimeout(function () { typed = ''; }, 700);
                for (var i = 0; i < select.options.length; i++) {
                    if (select.options[i].textContent.toLowerCase().indexOf(typed) === 0) {
                        open();
                        setActive(i);
                        break;
                    }
                }
            }
        });

        document.addEventListener('click', function (event) {
            if (!wrap.contains(event.target)) { close(); }
        });

        select._eolDropdown = { refresh: refresh };
        return select._eolDropdown;
    }

    window.EOLFilters = {
        byChapter: byChapter,
        bySequential: bySequential,
        chapterOptions: chapterOptions,
        sequentialOptions: sequentialOptions,
        fillSelect: fillSelect
    };
})(window, document);
