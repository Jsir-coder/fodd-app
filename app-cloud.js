const { createApp } = Vue;

// 云数据库适配器
class CloudDataSync {
  constructor() {
    this.storageKey = 'food_orders';
    this.listeners = [];
    this.syncInterval = null;
    this.useCloud = false;
    this.cloudType = 'deta'; // 'deta' | 'leancloud' | 'firebase'

    // 简易云存储配置（使用GitHub Gist作为免费云存储）
    this.gistId = localStorage.getItem('gist_id') || '';
    this.gistToken = localStorage.getItem('gist_token') || '';
  }

  async init() {
    // 检查是否配置了云存储
    if (this.gistId && this.gistToken) {
      this.useCloud = true;
      console.log('☁️ 云同步已启用');
      console.log('Gist ID:', this.gistId);
      console.log('Token:', this.gistToken.substring(0, 10) + '...');
      await this.syncFromCloud();
      this.startAutoSync();
    } else {
      console.log('📱 使用本地存储模式（未配置云同步）');
    }
    return this.getLocal();
  }

  // 获取本地数据
  getLocal() {
    try {
      const data = localStorage.getItem(this.storageKey);
      return data ? JSON.parse(data) : {};
    } catch (e) {
      console.error('读取本地数据失败:', e);
      return {};
    }
  }

  // 保存到本地和云端
  async save(orders) {
    try {
      // 保存到本地
      localStorage.setItem(this.storageKey, JSON.stringify(orders));
      this.notifyListeners(orders);

      // 保存到云端
      if (this.useCloud) {
        console.log('💾 正在同步到云端...');
        await this.syncToCloud(orders);
      } else {
        console.log('💾 已保存到本地存储');
      }

      return true;
    } catch (e) {
      console.error('保存数据失败:', e);
      return false;
    }
  }

  // 监听数据变化
  onChange(callback) {
    this.listeners.push(callback);
  }

  // 通知监听者
  notifyListeners(orders) {
    this.listeners.forEach(callback => callback(orders));
  }

  // 同步到云端 - 使用 GitHub Gist
  async syncToCloud(orders) {
    if (!this.gistId || !this.gistToken) return;

    try {
      const response = await fetch(`https://api.github.com/gists/${this.gistId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `token ${this.gistToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          files: {
            'food-orders.json': {
              content: JSON.stringify(orders, null, 2)
            }
          }
        })
      });

      if (response.ok) {
        console.log('✅ 数据已同步到云端');
      } else if (response.status === 401) {
        console.error('❌ Token 无效或已过期，请重新配置');
        alert('Token 已失效，请重新配置云同步');
        this.useCloud = false;
      } else {
        console.warn('❌ 云端同步失败，状态码:', response.status);
      }
    } catch (e) {
      console.warn('❌ 云端同步失败:', e);
    }
  }

  // 从云端同步
  async syncFromCloud() {
    if (!this.gistId || !this.gistToken) return;

    try {
      const response = await fetch(`https://api.github.com/gists/${this.gistId}`, {
        headers: {
          'Authorization': `token ${this.gistToken}`,
        }
      });

      if (response.ok) {
        const gist = await response.json();
        const fileContent = gist.files['food-orders.json']?.content;

        if (fileContent) {
          const cloudOrders = JSON.parse(fileContent);
          const localOrders = this.getLocal();

          // 比较云端和本地数据，如果不同则更新
          if (JSON.stringify(cloudOrders) !== JSON.stringify(localOrders)) {
            console.log('检测到云端数据更新，正在同步...');
            localStorage.setItem(this.storageKey, JSON.stringify(cloudOrders));
            this.notifyListeners(cloudOrders);
          }
        }
      } else if (response.status === 401) {
        console.error('Token 无效或已过期，请重新配置');
        this.useCloud = false;
      } else if (response.status === 404) {
        console.error('Gist 不存在，请检查 Gist ID');
        this.useCloud = false;
      }
    } catch (e) {
      console.warn('从云端同步失败:', e);
    }
  }

  // 启动自动同步
  startAutoSync() {
    if (this.syncInterval) return;

    // 每5秒同步一次，确保多用户编辑能快速看到
    this.syncInterval = setInterval(async () => {
      await this.syncFromCloud();
    }, 5000); // 每5秒同步一次

    console.log('🔄 自动同步已启动，每5秒检查一次云端更新');
  }

  // 停止自动同步
  stopAutoSync() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  // 创建新的 Gist（首次使用）
  async createGist(token) {
    try {
      const response = await fetch('https://api.github.com/gists', {
        method: 'POST',
        headers: {
          'Authorization': `token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          description: '点菜小程序数据存储',
          public: false,
          files: {
            'food-orders.json': {
              content: JSON.stringify({}, null, 2)
            }
          }
        })
      });

      if (response.ok) {
        const gist = await response.json();
        return gist.id;
      }
      return null;
    } catch (e) {
      console.error('创建Gist失败:', e);
      return null;
    }
  }
}

const cloudDataSync = new CloudDataSync();

createApp({
  data() {
    return {
      currentView: 'calendar',
      currentYear: new Date().getFullYear(),
      currentMonth: new Date().getMonth() + 1,
      selectedDateKey: '',
      selectedDate: '',
      selectedDishes: [],
      viewingOrder: null,
      orders: {},
      loading: false,
      loadingText: '加载中...',
      syncStatus: '📱 本地存储模式',
      weekdays: ['日', '一', '二', '三', '四', '五', '六'],

      menuCategories: [
        {
          name: '汤品',
          icon: '🍲',
          dishes: [
            { name: '紫菜汤', options: null },
            { name: '佛手瓜肉丝蛋汤', options: null },
            { name: '菠菜鸡蛋汤', options: ['默认', '加牛肉'] }
          ]
        },
        {
          name: '主食',
          icon: '🍜',
          dishes: [
            { name: '炒年糕', options: ['不辣', '微辣', '中辣', '超级辣'] },
            { name: '炒米线', options: ['不辣', '微辣', '中辣', '超级辣'] },
            { name: '饺子', options: null },
            { name: '蛋炒饭', options: null }
          ]
        },
        {
          name: '小炒',
          icon: '🥘',
          dishes: [
            { name: '芹菜炒牛肉', options: null },
            { name: '韭黄炒蛋', options: null }
          ]
        },
        {
          name: '烧烤',
          icon: '�串',
          dishes: [
            { name: '烤茄子', options: ['不辣', '微辣', '中辣', '超级辣'] }
          ]
        },
        {
          name: '主菜',
          icon: '🍖',
          dishes: [
            { name: '芋头煲', options: null },
            { name: '蒜蓉粉丝虾', options: null },
            { name: '酸菜鱼', options: null },
            { name: '板栗炖鸡', options: null },
            { name: '冬瓜虫草炖鸡', options: null }
          ]
        }
      ],

      // 子选项相关
      showingOptionsFor: null, // 当前显示选项的菜品
      pendingDish: null, // 待确认的菜品
      dishOptions: [] // 当前菜品的选项
    };
  },

  computed: {
    years() {
      const currentYear = new Date().getFullYear();
      return Array.from({ length: 5 }, (_, i) => currentYear - 2 + i);
    },

    calendarDays() {
      const year = this.currentYear;
      const month = this.currentMonth;
      const firstDay = new Date(year, month - 1, 1);
      const lastDay = new Date(year, month, 0);
      const firstDayWeek = firstDay.getDay();
      const daysInMonth = lastDay.getDate();
      const prevMonthLastDay = new Date(year, month - 1, 0).getDate();

      const days = [];

      for (let i = firstDayWeek - 1; i >= 0; i--) {
        const day = prevMonthLastDay - i;
        const dateKey = this.getDateKey(year, month - 1, day);
        days.push({
          day,
          dateKey,
          isCurrentMonth: false,
          isToday: false,
          hasOrder: !!this.orders[dateKey],
          dishes: this.orders[dateKey]?.dishes || [],
          key: `prev-${day}`
        });
      }

      const today = new Date();
      const todayStr = this.getDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate());

      for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = this.getDateKey(year, month, day);
        days.push({
          day,
          dateKey,
          isCurrentMonth: true,
          isToday: dateKey === todayStr,
          hasOrder: !!this.orders[dateKey],
          dishes: this.orders[dateKey]?.dishes || [],
          key: `current-${day}`
        });
      }

      const remainingDays = 42 - days.length;
      for (let day = 1; day <= remainingDays; day++) {
        const dateKey = this.getDateKey(year, month + 1, day);
        days.push({
          day,
          dateKey,
          isCurrentMonth: false,
          isToday: false,
          hasOrder: !!this.orders[dateKey],
          dishes: this.orders[dateKey]?.dishes || [],
          key: `next-${day}`
        });
      }

      return days;
    }
  },

  methods: {
    getDateKey(year, month, day) {
      const date = new Date(year, month - 1, day);
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    },

    formatDate(dateKey) {
      const [year, month, day] = dateKey.split('-');
      return `${year}年${parseInt(month)}月${parseInt(day)}日`;
    },

    prevMonth() {
      if (this.currentMonth === 1) {
        this.currentMonth = 12;
        this.currentYear--;
      } else {
        this.currentMonth--;
      }
    },

    nextMonth() {
      if (this.currentMonth === 12) {
        this.currentMonth = 1;
        this.currentYear++;
      } else {
        this.currentMonth++;
      }
    },

    changeMonth() {
      this.$forceUpdate();
    },

    selectDate(day) {
      if (!day.isCurrentMonth) return;

      this.selectedDateKey = day.dateKey;
      this.selectedDate = this.formatDate(day.dateKey);

      if (day.hasOrder) {
        this.viewingOrder = [...day.dishes];
        this.currentView = 'detail';
      } else {
        this.selectedDishes = [];
        this.currentView = 'ordering';
      }
    },

    isSelected(dishItem) {
      const dishName = typeof dishItem === 'string' ? dishItem : dishItem.name;
      // 检查是否有任何以这个菜名开头的选中项
      return this.selectedDishes.some(selected => {
        if (typeof selected === 'string') {
          return selected === dishName || selected.startsWith(dishName + '（');
        }
        return selected === dishName;
      });
    },

    toggleDish(dishItem) {
      const dishName = typeof dishItem === 'string' ? dishItem : dishItem.name;
      const dishOptions = typeof dishItem === 'object' ? dishItem.options : null;

      // 检查是否已选中
      const selectedIndex = this.selectedDishes.findIndex(selected => {
        if (typeof selected === 'string') {
          return selected === dishName || selected.startsWith(dishName + '（');
        }
        return selected === dishName;
      });

      if (selectedIndex > -1) {
        // 已选中，取消选择
        this.selectedDishes.splice(selectedIndex, 1);
        if (this.showingOptionsFor === dishName) {
          this.showingOptionsFor = null;
        }
      } else {
        // 未选中，检查是否需要显示选项
        if (dishOptions && dishOptions.length > 0) {
          // 显示选项弹窗
          this.showingOptionsFor = dishName;
          this.pendingDish = dishName;
          this.dishOptions = dishOptions;
        } else {
          // 直接添加
          this.selectedDishes.push(dishName);
        }
      }
    },

    selectDishOption(option) {
      if (this.pendingDish) {
        const fullDishName = `${this.pendingDish}（${option}）`;
        this.selectedDishes.push(fullDishName);
        this.showingOptionsFor = null;
        this.pendingDish = null;
        this.dishOptions = [];
      }
    },

    cancelDishOption() {
      this.showingOptionsFor = null;
      this.pendingDish = null;
      this.dishOptions = [];
    },

    removeDish(index) {
      this.selectedDishes.splice(index, 1);
    },

    cancelOrdering() {
      this.currentView = 'calendar';
      this.selectedDishes = [];
      this.showingOptionsFor = null;
      this.pendingDish = null;
      this.dishOptions = [];
    },

    async confirmOrder() {
      if (this.selectedDishes.length === 0) {
        alert('请至少选择一道菜');
        return;
      }

      this.loading = true;
      this.loadingText = '保存中...';

      const newOrders = { ...this.orders };
      newOrders[this.selectedDateKey] = {
        dishes: [...this.selectedDishes],
        timestamp: new Date().toISOString()
      };

      const success = await cloudDataSync.save(newOrders);

      if (success) {
        this.orders = newOrders;
        this.currentView = 'calendar';
        this.selectedDishes = [];
      } else {
        alert('保存失败，请重试');
      }

      this.loading = false;
    },

    backToCalendar() {
      this.currentView = 'calendar';
      this.viewingOrder = null;
    },

    editOrder() {
      this.selectedDishes = [...this.viewingOrder];
      this.currentView = 'ordering';
    },

    async deleteOrder() {
      if (!confirm('确定要删除这条点菜记录吗？')) {
        return;
      }

      this.loading = true;
      this.loadingText = '删除中...';

      const newOrders = { ...this.orders };
      delete newOrders[this.selectedDateKey];

      const success = await cloudDataSync.save(newOrders);

      if (success) {
        this.orders = newOrders;
        this.currentView = 'calendar';
        this.viewingOrder = null;
      } else {
        alert('删除失败，请重试');
      }

      this.loading = false;
    },

    async loadOrders() {
      this.loading = true;
      this.loadingText = '加载数据...';

      try {
        this.orders = await cloudDataSync.init();

        // 更新同步状态
        if (cloudDataSync.useCloud) {
          this.syncStatus = '☁️ 云同步已启用';
        } else {
          this.syncStatus = '📱 本地存储模式';
        }
      } catch (error) {
        console.error('加载数据失败:', error);
      } finally {
        this.loading = false;
      }
    }
  },

  async mounted() {
    await this.loadOrders();

    // 监听其他标签页的变化
    window.addEventListener('storage', (e) => {
      if (e.key === 'food_orders' && e.newValue) {
        this.orders = JSON.parse(e.newValue);
      }
    });

    // 监听云同步数据变化
    cloudDataSync.onChange((orders) => {
      this.orders = orders;
    });
  },

  beforeUnmount() {
    cloudDataSync.stopAutoSync();
  }
}).mount('#app');
