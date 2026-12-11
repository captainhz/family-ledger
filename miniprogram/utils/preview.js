// WorkBuddy's local browser card only. Native mini programs never meet this condition.
function localCard(){return typeof window!=='undefined'&&typeof document!=='undefined'&&/^(127\.0\.0\.1|localhost)$/.test(window.location?.hostname||'');}
module.exports={localCard};
