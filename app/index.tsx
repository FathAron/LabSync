import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../src/context/AppContext';
import { colors, radius, spacing } from '../src/styles/theme';

const IndexRoute = () => {
  const { authLoading, currentUser, currentRole } = useApp();

  if (authLoading) {
    return (
      <View style={styles.splash}>
        <View style={styles.logoBadge}>
          <Ionicons name="flask-outline" size={28} color="#FFFFFF" />
        </View>
        <Text style={styles.brand}>LabSync</Text>
        <ActivityIndicator
          size="small"
          color={colors.primary}
          style={styles.spinner}
        />
      </View>
    );
  }

  if (!currentUser) {
    return <Redirect href="/(auth)/welcome" />;
  }

  if (currentRole === 'student') {
    return <Redirect href="/student" />;
  }

  return <Redirect href="/assistant" />;
};

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: -0.3,
  },
  spinner: {
    marginTop: spacing.xs,
  },
});

export default IndexRoute;
