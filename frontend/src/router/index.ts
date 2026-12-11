import { createRouter, createWebHistory } from 'vue-router'
import WorkspaceLayout from '../layouts/WorkspaceLayout.vue'
import { useAppConfigStore } from '../stores/appConfig'
import { useAuthStore } from '../stores/auth'
import LoginView from '../views/LoginView.vue'
import RegisterView from '../views/RegisterView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/LandingView.vue')
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView
    },
    {
      path: '/register',
      name: 'register',
      component: RegisterView
    },
    {
      path: '/',
      component: WorkspaceLayout,
      meta: { requiresAuth: true },
      children: [
        {
          path: 'discover',
          name: 'discover',
          component: () => import('../views/DiscoverView.vue')
        },
        {
          path: 'demos',
          name: 'demoCatalog',
          component: () => import('../views/DemoCatalogView.vue')
        },
        {
          path: 'demos/gravity-energy',
          name: 'gravityDemo',
          component: () => import('../views/DemoLessonView.vue')
        },
        {
          path: 'demos/linear-function',
          name: 'linearDemo',
          component: () => import('../views/LinearFunctionView.vue')
        },
        {
          path: 'demos/array-insertion',
          name: 'arrayDemo',
          component: () => import('../views/ArrayInsertionView.vue')
        },
        {
          path: 'demos/memory-read-write',
          name: 'memoryDemo',
          component: () => import('../views/DemoLessonView.vue'),
          props: { slug: 'memory-read-write' }
        },
        {
          path: 'demos/binary-search',
          name: 'binarySearchDemo',
          component: () => import('../views/BinarySearchView.vue')
        },
        {
          path: 'demos/cpu-add',
          name: 'cpuDemo',
          component: () => import('../features/interactive-3d/lessons/cpu-add/CpuLesson.vue')
        },
        {
          path: 'dashboard',
          name: 'dashboard',
          component: () => import('../views/DashboardView.vue')
        },
        {
          path: 'chat',
          name: 'chat',
          component: () => import('../views/ChatView.vue')
        },
        {
          path: 'learn',
          name: 'learn',
          component: () => import('../views/LearningPathView.vue')
        },
        {
          path: 'knowledge-graph',
          name: 'knowledgeGraph',
          component: () => import('../views/KnowledgeGraphView.vue')
        },
        {
          path: 'practice',
          name: 'practice',
          component: () => import('../views/PracticeView.vue')
        },
        {
          path: 'library',
          name: 'library',
          component: () => import('../views/KnowledgeLibraryView.vue')
        },
        {
          path: 'analysis',
          name: 'analysis',
          component: () => import('../views/LearningAnalysisView.vue')
        },
        {
          path: 'agent',
          name: 'agent',
          component: () => import('../views/AgentSuggestionsView.vue')
        },
        {
          path: 'profile',
          name: 'profile',
          component: () => import('../views/ProfileView.vue')
        }
      ]
    }
  ]
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()
  const appConfigStore = useAppConfigStore()
  const requiresAuth = to.matched.some((record) => record.meta.requiresAuth)

  await appConfigStore.load()
  if (to.name === 'home' && authStore.isAuthenticated) {
    return '/chat'
  }
  if (to.name === 'register' && !appConfigStore.registrationEnabled) {
    return '/login'
  }
  if (to.name === 'knowledgeGraph' && to.query.mode === 'personal' && !appConfigStore.personalGraphEnabled) {
    return '/library'
  }
  if (to.name === 'agent' && !appConfigStore.agentEnabled) {
    return '/chat'
  }
  if ((to.name === 'gravityDemo' || to.name === 'linearDemo' || to.name === 'arrayDemo' || to.name === 'cpuDemo' || to.name === 'binarySearchDemo' || to.name === 'demoCatalog') && !appConfigStore.demoEnabled) {
    return '/chat'
  }

  if (requiresAuth && !authStore.isAuthenticated) {
    return '/login'
  }
  if ((to.name === 'login' || to.name === 'register') && authStore.isAuthenticated) {
    return '/chat'
  }
  if (requiresAuth && authStore.isAuthenticated && !authStore.user) {
    try {
      await authStore.loadCurrentUser()
    } catch {
      authStore.logout()
      return '/login'
    }
  }
  if (to.name === 'chat' && typeof to.query.panel === 'string') {
    const destinations: Record<string, string> = { map: 'knowledgeGraph', practice: 'practice', sources: 'library', progress: 'analysis' }
    const destination = destinations[to.query.panel]
    if (destination) {
      const { panel: _panel, ...query } = to.query
      return { name: destination, query, replace: true }
    }
  }
})

export default router
