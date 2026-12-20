import {createClient} from '@supabase/supabase-js';
export {createProgressSync} from './account-sync.js';

export const configured = Boolean(__ACCOUNT_URL__ && __ACCOUNT_PUBLIC_KEY__);

export function createAccountClient() {
  const client = createClient(__ACCOUNT_URL__, __ACCOUNT_PUBLIC_KEY__, {
    auth:{storageKey:'math-frontier-auth-v1', detectSessionInUrl:false}
  });
  const check = ({data,error}) => {
    if (error) throw error;
    return data;
  };
  return {
    async currentUser() {
      const {session} = check(await client.auth.getSession());
      return session?.user ?? null;
    },
    onAccountChange(callback) {
      client.auth.onAuthStateChange((event,session) => {
        if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
          setTimeout(() => callback(session?.user ?? null), 0);
        }
      });
    },
    async requestCode(email, create) {
      check(await client.auth.signInWithOtp({email, options:{shouldCreateUser:create}}));
    },
    async verifyCode(email, token) {
      const {user} = check(await client.auth.verifyOtp({email,token,type:'email'}));
      return user;
    },
    async signOut() {
      check(await client.auth.signOut({scope:'local'}));
    },
    async read(userId) {
      return check(await client.from('math_progress')
        .select('payload, revision').eq('user_id',userId).maybeSingle());
    },
    async write(userId, payload, revision) {
      const table = client.from('math_progress');
      const result = revision === 0
        ? await table.insert({user_id:userId,payload,revision:1}).select('revision').single()
        : await table.update({payload, revision:revision+1}).eq('user_id',userId).eq('revision',revision)
          .select('revision').maybeSingle();
      if ((revision === 0 && result.error?.code === '23505') || (!result.error && !result.data)) {
        throw Object.assign(new Error('Progress was changed on another device'), {code:'PROGRESS_CONFLICT'});
      }
      return check(result).revision;
    }
  };
}
