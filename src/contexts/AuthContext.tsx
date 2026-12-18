import React, { createContext, useContext, useEffect, useState } from 'react'
import { User, Session, AuthError } from '@supabase/supabase-js'
import { supabase } from '@/integrations/supabase/client'

// Import user roles from types
import { UserRole } from '@/lib/types';

// Extended user profile with role
export interface UserProfile {
  id: string
  first_name: string
  last_name: string
  email: string
  role: UserRole
  phone?: string
  address?: string
  created_at?: string
  updated_at?: string
}

interface AuthContextType {
  user: User | null
  session: Session | null
  profile: UserProfile | null
  loading: boolean
  userRole: UserRole | null
  signUp: (email: string, password: string, userData: { firstName: string; lastName: string; role: UserRole }) => Promise<{ error: AuthError | null }>
  signIn: (email: string, password: string) => Promise<{ error: AuthError | null }>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<{ error: AuthError | null }>
  updatePassword: (password: string) => Promise<{ error: AuthError | null }>
  updateProfile: (data: Partial<UserProfile>) => Promise<{ error: Error | null }>
  switchRole: (newRole: UserRole) => Promise<{ error: Error | null }>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

interface AuthProviderProps {
  children: React.ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const savedActiveRole = (typeof window !== 'undefined' ? localStorage.getItem('hl_active_role') : null) as UserRole | null
  const [userRole, setUserRole] = useState<UserRole | null>(savedActiveRole)
  const [loading, setLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)

  // Fetch user profile from Supabase
  const fetchProfile = async (userId: string): Promise<UserProfile | null> => {
    try {
      setProfileLoading(true)
      console.log('Fetching profile for user:', userId)
      
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .single()

      if (error) {
        console.error('Error fetching profile:', error)
        return null
      }

      console.log('Profile fetched successfully:', data)
      return data as UserProfile
    } catch (error) {
      console.error('Exception fetching profile:', error)
      return null
    } finally {
      setProfileLoading(false)
    }
  }

  // Handle auth state changes
  const handleAuthStateChange = async (event: string, session: Session | null) => {
    console.log('Auth state change:', event, session?.user?.id)
    
    setSession(session)
    setUser(session?.user ?? null)
    
    if (session?.user) {
      // Retain or determine role without resetting to null
      const metaRole = (session.user.user_metadata?.role as UserRole) || 
                       (session.user.user_metadata?.requestedRole as UserRole)
      const currentSavedRole = (typeof window !== 'undefined' ? localStorage.getItem('hl_active_role') : null) as UserRole | null
      const resolvedRole = currentSavedRole || metaRole || UserRole.FARMER
      
      setUserRole(prev => prev || resolvedRole)

      // Fetch full profile in background
      fetchProfile(session.user.id)
        .then((userProfile) => {
          if (userProfile) {
            setProfile(userProfile)
            const activeRole = (typeof window !== 'undefined' ? localStorage.getItem('hl_active_role') : null) as UserRole | null
            if (!activeRole && userProfile.role) {
              setUserRole(userProfile.role as UserRole)
              localStorage.setItem('hl_active_role', userProfile.role)
            }
          }
        })
        .catch((err) => console.error('Profile fetch error:', err))
    } else {
      // User is not authenticated, clear profile
      setProfile(null)
      setUserRole(null)
      if (typeof window !== 'undefined') {
        localStorage.removeItem('hl_active_role')
      }
    }
    
    // Mark initial load completed immediately after session processed
    setLoading(false)
  }

  useEffect(() => {
    console.log('AuthProvider: Setting up auth state listener')
    
    // Set up auth state listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(handleAuthStateChange)

    // Get initial session
    const getInitialSession = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession()
        
        if (error) {
          console.error('Error getting initial session:', error)
          const saved = localStorage.getItem('hl_demo_user')
          if (saved) {
            const parsed = JSON.parse(saved)
            createLocalDemoSession(parsed.profile.email, {
              firstName: parsed.profile.first_name,
              lastName: parsed.profile.last_name,
              role: parsed.profile.role,
            })
          }
          setLoading(false)
          return
        }

        if (!session) {
          const saved = localStorage.getItem('hl_demo_user')
          if (saved) {
            const parsed = JSON.parse(saved)
            createLocalDemoSession(parsed.profile.email, {
              firstName: parsed.profile.first_name,
              lastName: parsed.profile.last_name,
              role: parsed.profile.role,
            })
            setLoading(false)
            return
          }
        }

        console.log('Initial session:', session?.user?.id)
        
        // Manually trigger auth state change for initial session
        await handleAuthStateChange('INITIAL_SESSION', session)
      } catch (error) {
        console.error('Exception getting initial session:', error)
        const saved = localStorage.getItem('hl_demo_user')
        if (saved) {
          const parsed = JSON.parse(saved)
          createLocalDemoSession(parsed.profile.email, {
            firstName: parsed.profile.first_name,
            lastName: parsed.profile.last_name,
            role: parsed.profile.role,
          })
        }
        setLoading(false)
      }
    }

    getInitialSession()

    return () => {
      console.log('AuthProvider: Cleaning up auth state listener')
      subscription.unsubscribe()
    }
  }, [])

  const createLocalDemoSession = (
    email: string,
    userData?: { firstName?: string; lastName?: string; role?: UserRole }
  ) => {
    const role = userData?.role || (localStorage.getItem('hl_active_role') as UserRole) || UserRole.FARMER
    const firstName = userData?.firstName || email.split('@')[0] || 'Demo'
    const lastName = userData?.lastName || 'User'
    const fakeUser = {
      id: `demo-${btoa(email).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`,
      email,
      user_metadata: { firstName, lastName, role, requestedRole: role },
      app_metadata: { provider: 'demo_local' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as unknown as User

    const fakeSession = {
      access_token: 'demo-local-token',
      refresh_token: 'demo-local-refresh',
      token_type: 'bearer',
      expires_in: 3600,
      user: fakeUser,
    } as unknown as Session

    const fakeProfile: UserProfile = {
      id: fakeUser.id,
      first_name: firstName,
      last_name: lastName,
      email,
      role,
    }

    localStorage.setItem('hl_demo_user', JSON.stringify({ user: fakeUser, profile: fakeProfile }))
    localStorage.setItem('hl_active_role', role)
    setSession(fakeSession)
    setUser(fakeUser)
    setProfile(fakeProfile)
    setUserRole(role)
  }

  const signUp = async (email: string, password: string, userData: { firstName: string; lastName: string; role: UserRole }) => {
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            firstName: userData.firstName,
            lastName: userData.lastName,
            role: userData.role,
            requestedRole: userData.role
          }
        }
      })
      if (error && /failed to fetch|network|err_name_not_resolved/i.test(error.message)) {
        console.warn('Supabase unreachable; using local demo session for signUp.')
        createLocalDemoSession(email, userData)
        return { error: null }
      }
      return { error }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/failed to fetch|network|fetch/i.test(msg)) {
        console.warn('Supabase unreachable; using local demo session for signUp.')
        createLocalDemoSession(email, userData)
        return { error: null }
      }
      return { error: err as AuthError }
    }
  }
  
  const updateProfile = async (data: Partial<UserProfile>) => {
    try {
      if (!user) throw new Error('User not authenticated')
      
      const { error } = await supabase
        .from('profiles')
        .update(data)
        .eq('user_id', user.id)
      
      if (error) throw error
      
      // Refresh the profile after update
      const updatedProfile = await fetchProfile(user.id)
      setProfile(updatedProfile)
      setUserRole(updatedProfile?.role || null)
      
      return { error: null }
    } catch (error) {
      console.error('Error updating profile:', error)
      return { error: error as Error }
    }
  }

  const switchRole = async (newRole: UserRole) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('hl_active_role', newRole)
      }
      setUserRole(newRole)
      if (user) {
        await supabase.rpc('switch_active_role', { new_role: newRole }).catch(() => {})
        const updatedProfile = await fetchProfile(user.id).catch(() => null)
        if (updatedProfile) setProfile(updatedProfile)
      }
      return { error: null }
    } catch (error) {
      console.error('Error switching role:', error)
      return { error: error as Error }
    }
  }

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      })
      if (error && /failed to fetch|network|err_name_not_resolved/i.test(error.message)) {
        console.warn('Supabase unreachable; using local demo session for signIn.')
        const saved = localStorage.getItem('hl_demo_user')
        const parsed = saved ? JSON.parse(saved) : null
        createLocalDemoSession(email, parsed?.profile ? {
          firstName: parsed.profile.first_name,
          lastName: parsed.profile.last_name,
          role: parsed.profile.role,
        } : undefined)
        return { error: null }
      }
      return { error }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/failed to fetch|network|fetch/i.test(msg)) {
        console.warn('Supabase unreachable; using local demo session for signIn.')
        createLocalDemoSession(email)
        return { error: null }
      }
      return { error: err as AuthError }
    }
  }

  const signOut = async () => {
    try {
      await supabase.auth.signOut().catch(() => {})
    } finally {
      // Proactively clear local auth state to avoid UI flashes
      localStorage.removeItem('hl_demo_user')
      setSession(null)
      setUser(null)
      setProfile(null)
      setUserRole(null)
    }
  }

  const resetPassword = async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`
    })
    return { error }
  }

  const updatePassword = async (password: string) => {
    const { error } = await supabase.auth.updateUser({
      password
    })
    return { error }
  }

  const value: AuthContextType = {
    user,
    session,
    profile,
    loading,
    userRole,
    signUp,
    signIn,
    signOut,
    resetPassword,
    updatePassword,
    updateProfile,
    switchRole
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
