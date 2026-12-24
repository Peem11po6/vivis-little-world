/* One game account per player. The only transport for a code is the HTTPS POST body. */
(() => {
  'use strict';
  const endpoint = window.VIVI_SUPABASE_URL + '/rest/v1/rpc/vivi_sync';
  const apiKey = window.VIVI_SUPABASE_ANON_KEY;
  function newCode() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),
      n => n.toString(16).padStart(2, '0')).join('');
  }
  function cleanCode(raw) {
    const code = raw.replace(/[\s-]/g, '').toLowerCase();
    return /^[0-9a-f]{32}$/.test(code) ? code : null;
  }
  function profile(player) {
    const {name,stats,updated} = player;
    return {name,stats,updated};
  }
  function connect(player) {
    for (const letter of player.letters) {
      letter.id ||= crypto.randomUUID();
      delete letter.seq;
    }
    player.link = {code:newCode(), creating:true, dirty:true, cursor:0};
  }
  function pending(player) {
    return player.link && (player.link.creating || player.link.dirty || player.letters.some(l=>!l.seq));
  }
  function pack(player) {
    const {link} = player;
    return {
      p_code:link.code, p_create:!!link.creating, p_after:link.cursor,
      p_profile:link.dirty ? profile(player) : null,
      p_letters:player.letters.filter(l=>!l.seq).slice(0,20)
    };
  }
  async function request(payload) {
    const ctl = new AbortController();
    const timeout = setTimeout(()=>ctl.abort(),15000);
    try {
      const response = await fetch(endpoint,{
        method:'POST', credentials:'omit', redirect:'error', cache:'no-store',
        headers:{apikey:apiKey,'Content-Type':'application/json'},
        body:JSON.stringify(payload),signal:ctl.signal
      });
      if (!response.ok) throw new Error('sync');
      const data = await response.json();
      if (data.found === false) throw new Error('missing');
      if (!data.found || !Array.isArray(data.letters) || !data.stats) throw new Error('sync');
      return data;
    } finally {
      clearTimeout(timeout);
    }
  }
  function merge(player,sent,remote) {
    // Preserve actions and letters added while the request was running.
    if (!player.link.dirty || sent.p_profile?.updated === player.updated) {
      Object.assign(player,profile(remote));
      player.link.dirty = false;
    }
    player.link.creating = false;
    if (remote.letters.length) {
      const all = new Map(player.letters.map(l=>[l.id,l]));
      for (const l of remote.letters) {
        all.set(l.id,l);
        player.link.cursor = Math.max(player.link.cursor,l.seq);
      }
      player.letters = Array.from(all.values()).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
    }
    player.link.last = Date.now();
    return pending(player) || remote.letters.length === 40;
  }
  function open(code,remote) {
    const player = {
      id:'p'+crypto.randomUUID(), ...profile(remote), letters:[],
      link:{code,cursor:0,dirty:false,creating:false}
    };
    merge(player,{},remote);
    return player;
  }
  window.ViviCloud = Object.freeze({connect,cleanCode,open,request,pending,merge,pack});
})();
