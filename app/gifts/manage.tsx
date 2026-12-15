import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import GiftModelViewer from '../../components/GiftModelViewer';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAuth } from '../../lib/auth';
import { getPlatformRoles } from '../../lib/market-official';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';
import type { GiftRarity } from '../../lib/gifts';
import { useThemedStyles } from "../../lib/theme-styles";

const db = supabase as any;
const BUCKET = 'gift-assets';
const MAX_MODEL_PACKAGE_BYTES = 100 * 1024 * 1024;
const MODEL_COMPANION_EXTENSIONS = new Set(['mtl', 'png', 'jpg', 'jpeg', 'webp']);
const rarities: GiftRarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

type Asset = { uri: string; name: string; size?: number; mimeType?: string; file?: Blob };
type Gift = { id: string; title: string; description: string; slug: string; coin_price: number; rarity: GiftRarity; is_published: boolean; asset_path: string; asset_format: 'glb' | 'obj'; preview_path: string | null; collection_id: string | null; created_at: string };
type GiftCollection = { id: string; slug: string; title: string; description: string; cover_path: string | null; sort_order: number; is_active: boolean; created_at: string; expires_at: string | null };
type SecretCodeReward = 'coins' | 'gift' | 'combo';
type SecretCode = {
  id: string;
  name: string;
  code_hint: string;
  reward_type: SecretCodeReward;
  coin_amount: number;
  gift_id: string | null;
  max_redemptions: number | null;
  redemption_count: number;
  expires_at: string | null;
  is_active: boolean;
  revoked_at: string | null;
  created_at: string;
  created_by_username?: string | null;
};
type SecretCodeRedemption = {
  id: string;
  secret_code_id: string;
  user_id: string;
  reward_type: SecretCodeReward;
  coins_awarded: number;
  gift_id: string | null;
  redeemed_at: string;
  code_hint: string;
  username: string | null;
  full_name: string | null;
};
type SecretCodeStats = {
  total_codes: number;
  active_codes: number;
  total_redemptions: number;
  total_coins_awarded: number;
  total_gifts_awarded: number;
};

function slugify(value: string) {
  return value.normalize('NFKD').toLowerCase().trim()
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').slice(0, 72);
}
function extension(name: string) { return name.split('.').pop()?.toLowerCase() ?? ''; }

function getGiftErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const value = error as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const parts = [value.message, value.details, value.hint, value.code]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0);
    if (parts.length) return parts.join(' · ');
  }
  return fallback;
}

function safeAssetFileName(name: string) {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? '';
  return base.replace(/[?#%]/g, '_').trim();
}

function modelAssetContentType(name: string) {
  const ext = extension(name);
  if (ext === 'glb') return 'model/gltf-binary';
  if (ext === 'obj' || ext === 'mtl') return 'application/octet-stream';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

async function uploadAsset(asset: Asset, path: string, contentType: string) {
  // Expo DocumentPicker exposes the native browser File/Blob on web. Upload it
  // directly instead of fetching its blob: URI through the React Native fetch polyfill.
  let fileBody = asset.file;
  if (!fileBody) {
    const response = await fetch(asset.uri);
    if (!response.ok) throw new Error('Selected file could not be read.');
    fileBody = await response.blob();
  }
  const { error } = await supabase.storage.from(BUCKET).upload(path, fileBody, { contentType, upsert: false });
  if (error) throw error;
}

async function uploadModelAssets(files: Asset[], slug: string, stamp: string) {
  const model = files.find((file) => ['glb', 'obj'].includes(extension(file.name)));
  if (!model) throw new Error('Choose one GLB or OBJ model file first.');

  const isObjModel = extension(model.name) === 'obj';
  const folder = isObjModel ? `catalog/${slug}/${stamp}/model` : `catalog/${slug}`;
  const uploadedPaths: string[] = [];
  const names = new Set<string>();

  try {
    for (const file of files) {
      const name = safeAssetFileName(file.name);
      const ext = extension(name);
      if (!name || (!['glb', 'obj'].includes(ext) && !MODEL_COMPANION_EXTENSIONS.has(ext))) {
        throw new Error('OBJ packages may include only one OBJ, its MTL file and PNG/JPG/WebP textures.');
      }
      const nameKey = name.toLowerCase();
      if (names.has(nameKey)) throw new Error('Two selected model files have the same filename.');
      names.add(nameKey);

      const storedName = isObjModel ? name : `${stamp}-${name}`;
      const path = `${folder}/${storedName}`;
      await uploadAsset(file, path, modelAssetContentType(name));
      uploadedPaths.push(path);
    }

    const modelName = safeAssetFileName(model.name);
    const storedModelName = isObjModel ? modelName : `${stamp}-${modelName}`;
    return {
      assetPath: `${folder}/${storedModelName}`,
      assetFormat: isObjModel ? 'obj' as const : 'glb' as const,
      uploadedPaths,
    };
  } catch (error) {
    if (uploadedPaths.length) {
      try { await supabase.storage.from(BUCKET).remove(uploadedPaths); } catch { /* keep the original upload error */ }
    }
    throw error;
  }
}

async function removeModelAssets(assetPath: string) {
  const parts = assetPath.split('/');
  const isManagedModelFolder = parts.length >= 5 && parts[0] === 'catalog' && parts[3] === 'model';

  if (!isManagedModelFolder) {
    const { error } = await supabase.storage.from(BUCKET).remove([assetPath]);
    if (error) throw error;
    return;
  }

  const folder = parts.slice(0, -1).join('/');
  const { data, error: listError } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
  if (listError) throw listError;
  const paths = (data ?? []).filter((file) => !!file.name).map((file) => `${folder}/${file.name}`);
  if (!paths.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw error;
}

export default function GiftsManageScreen() {
  const lumoStyles = useThemedStyles(styles);
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user?.id ?? '';
  const [roles, setRoles] = useState<string[]>([]);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [collections, setCollections] = useState<GiftCollection[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [managerSection, setManagerSection] = useState<'gifts' | 'parties' | 'codes'>('gifts');
  const [partyGiftSearch, setPartyGiftSearch] = useState('');
  const [collectionTitle, setCollectionTitle] = useState('');
  const [collectionDescription, setCollectionDescription] = useState('');
  const [collectionExpiresOn, setCollectionExpiresOn] = useState('');
  const [collectionSaving, setCollectionSaving] = useState(false);
  const [deleteConfirmCollectionId, setDeleteConfirmCollectionId] = useState('');
  const [deletingCollectionId, setDeletingCollectionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [giftTitle, setGiftTitle] = useState('');
  const [giftDescription, setGiftDescription] = useState('');
  const [coinPrice, setCoinPrice] = useState('');
  const [rarity, setRarity] = useState<GiftRarity>('common');
  const [modelFiles, setModelFiles] = useState<Asset[]>([]);
  const [previewFile, setPreviewFile] = useState<Asset | null>(null);

  const [editingGiftId, setEditingGiftId] = useState('');
  const [editGiftTitle, setEditGiftTitle] = useState('');
  const [editGiftDescription, setEditGiftDescription] = useState('');
  const [editCoinPrice, setEditCoinPrice] = useState('');
  const [editRarity, setEditRarity] = useState<GiftRarity>('common');
  const [editModelFiles, setEditModelFiles] = useState<Asset[]>([]);
  const [editPreviewFile, setEditPreviewFile] = useState<Asset | null>(null);
  const [editRemovePreview, setEditRemovePreview] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [deleteConfirmGiftId, setDeleteConfirmGiftId] = useState('');
  const [deletingGiftId, setDeletingGiftId] = useState('');

  const [secretCodes, setSecretCodes] = useState<SecretCode[]>([]);
  const [secretCodeRedemptions, setSecretCodeRedemptions] = useState<SecretCodeRedemption[]>([]);
  const [secretCodeStats, setSecretCodeStats] = useState<SecretCodeStats | null>(null);
  const [secretCodeLoading, setSecretCodeLoading] = useState(false);
  const [secretCodeWorking, setSecretCodeWorking] = useState(false);
  const [busyCodeId, setBusyCodeId] = useState('');
  const [deletingCodeId, setDeletingCodeId] = useState('');
  const [deleteConfirmCodeId, setDeleteConfirmCodeId] = useState('');
  const [secretCodeName, setSecretCodeName] = useState('');
  const [rewardType, setRewardType] = useState<SecretCodeReward>('coins');
  const [rewardCoins, setRewardCoins] = useState('500');
  const [rewardGiftId, setRewardGiftId] = useState('');
  const [validForDays, setValidForDays] = useState('0');
  const [generatedCode, setGeneratedCode] = useState('');

  const canManage = roles.some((role) => ['owner', 'developer', 'admin'].includes(role));

  const load = useCallback(async () => {
    if (!userId) { setRoles([]); setGifts([]); setCollections([]); setSecretCodes([]); setSecretCodeRedemptions([]); setSecretCodeStats(null); setSecretCodeLoading(false); setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const [nextRoles, giftResult, collectionResult] = await Promise.all([
        getPlatformRoles(userId),
        db.from('gift_catalog').select('id, title, description, slug, coin_price, rarity, is_published, asset_path, asset_format, preview_path, collection_id, created_at').order('created_at', { ascending: false }),
        db.from('gift_collections').select('id, slug, title, description, cover_path, sort_order, is_active, created_at, expires_at').order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      ]);
      if (giftResult.error) throw giftResult.error;
      if (collectionResult.error) throw collectionResult.error;
      setRoles(nextRoles);
      const nextGifts = (giftResult.data ?? []).map((item: Gift) => ({ ...item, coin_price: Number(item.coin_price) }));
      setGifts(nextGifts);
      const loadedCollections = (collectionResult.data ?? []) as GiftCollection[];
      setCollections(loadedCollections);
      setSelectedCollectionId((current) => {
        const currentParty = loadedCollections.find((item) => item.id === current && item.is_active && (!item.expires_at || new Date(item.expires_at).getTime() > Date.now()));
        return currentParty?.id || '';
      });

      if (nextRoles.some((role) => ['owner', 'developer', 'admin'].includes(role))) {
        setSecretCodeLoading(true);
        const { data: codeData, error: codeError } = await supabase.functions.invoke(
          'lumo-secret-codes',
          { body: { action: 'list' } },
        );
        if (codeError) throw codeError;
        if (!codeData?.success) throw new Error(codeData?.error ?? 'Secret Codes could not be loaded.');
        setSecretCodes((codeData.codes ?? []) as SecretCode[]);
        setSecretCodeRedemptions((codeData.redemptions ?? []) as SecretCodeRedemption[]);
        setSecretCodeStats((codeData.stats ?? null) as SecretCodeStats | null);
      } else {
        setSecretCodes([]);
        setSecretCodeRedemptions([]);
        setSecretCodeStats(null);
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Gift management data could not be loaded.'); }
    finally { setLoading(false); setSecretCodeLoading(false); }
  }, [userId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const pickModelFiles = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;

      const selected = result.assets;
      const modelFilesSelected = selected.filter((asset) => ['glb', 'obj'].includes(extension(asset.name)));
      if (modelFilesSelected.length !== 1) {
        setError('Select exactly one .glb or .obj model. For OBJ, also select its .mtl and texture files together.');
        return;
      }

      const modelExtension = extension(modelFilesSelected[0].name);
      const allowedExtensions = modelExtension === 'glb'
        ? new Set(['glb'])
        : new Set(['obj', ...MODEL_COMPANION_EXTENSIONS]);
      if (selected.some((asset) => !allowedExtensions.has(extension(asset.name)))) {
        setError(modelExtension === 'glb'
          ? 'GLB upload accepts only one .glb file.'
          : 'OBJ packages may include an .obj, its .mtl file and PNG/JPG/WebP textures.');
        return;
      }

      const totalSize = selected.reduce((sum, asset) => sum + (asset.size ?? 0), 0);
      if (totalSize > MAX_MODEL_PACKAGE_BYTES) {
        setError('The complete 3D model package must be 100 MB or smaller.');
        return;
      }

      setModelFiles(selected.map((asset) => ({
        uri: asset.uri, name: asset.name, size: asset.size, mimeType: asset.mimeType, file: asset.file,
      })));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not choose the 3D model files.'); }
  };

  const pickPreview = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp'], multiple: false, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (!['png', 'jpg', 'jpeg', 'webp'].includes(extension(asset.name))) { setError('Preview must be PNG, JPG or WebP.'); return; }
      if (asset.size != null && asset.size > 12 * 1024 * 1024) { setError('Preview image must be 12 MB or smaller.'); return; }
      setPreviewFile({ uri: asset.uri, name: asset.name, size: asset.size, mimeType: asset.mimeType, file: asset.file });
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not choose preview image.'); }
  };

  const createCollection = async () => {
    const title = collectionTitle.trim();
    const slug = slugify(title);
    const expiryInput = collectionExpiresOn.trim();
    let expiresAt: string | null = null;

    if (title.length < 2 || title.length > 80 || !slug) {
      setError('Party name must be between 2 and 80 characters.');
      return;
    }
    if (collections.some((item) => item.slug === slug)) {
      setError('A party with this name already exists.');
      return;
    }
    if (expiryInput) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryInput)) {
        setError('Use the expiry date format YYYY-MM-DD.');
        return;
      }
      const [year, month, day] = expiryInput.split('-').map(Number);
      const expiryDate = new Date(year, month - 1, day, 23, 59, 59);
      if (Number.isNaN(expiryDate.getTime()) || expiryDate.getFullYear() !== year || expiryDate.getMonth() !== month - 1 || expiryDate.getDate() !== day) {
        setError('Enter a real calendar date for the party expiry.');
        return;
      }
      if (expiryDate.getTime() <= Date.now()) {
        setError('Party expiry must be today or a future date.');
        return;
      }
      expiresAt = expiryDate.toISOString();
    }

    setCollectionSaving(true);
    setError('');
    setNotice('');
    try {
      const { data, error: insertError } = await db.from('gift_collections').insert({
        slug,
        title,
        description: collectionDescription.trim(),
        sort_order: collections.length,
        is_active: true,
        expires_at: expiresAt,
        created_by: userId,
        updated_by: userId,
      }).select('id, slug, title, description, cover_path, sort_order, is_active, created_at, expires_at').single();
      if (insertError) throw insertError;
      const created = data as GiftCollection;
      setCollections((current) => [...current, created]);
      setSelectedCollectionId(created.id);
      setNotice(expiresAt
        ? `${title} created. It will leave the Party filters after its expiry; its gifts stay in All Gifts.`
        : `${title} created. Its gifts will remain available in All Gifts.`);
      setCollectionTitle('');
      setCollectionDescription('');
      setCollectionExpiresOn('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Party could not be created.');
    } finally {
      setCollectionSaving(false);
    }
  };

  const deleteCollection = async (collection: GiftCollection) => {
    setDeletingCollectionId(collection.id);
    setError('');
    setNotice('');
    try {
      const { error: deleteError } = await db.from('gift_collections').delete().eq('id', collection.id);
      if (deleteError) throw deleteError;

      setCollections((current) => current.filter((item) => item.id !== collection.id));
      setGifts((current) => current.map((gift) => gift.collection_id === collection.id
        ? { ...gift, collection_id: null }
        : gift));
      setSelectedCollectionId((current) => current === collection.id ? '' : current);
      setDeleteConfirmCollectionId('');
      setNotice(`${collection.title} deleted. Its gifts were kept in the catalogue and All Gifts.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Party could not be deleted.');
    } finally {
      setDeletingCollectionId('');
    }
  };

  const assignGiftToCollection = async (item: Gift, collectionId: string | null) => {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      const { error: updateError } = await db.from('gift_catalog').update({
        collection_id: collectionId,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      }).eq('id', item.id);
      if (updateError) throw updateError;

      setGifts((current) => current.map((gift) => gift.id === item.id
        ? { ...gift, collection_id: collectionId }
        : gift));
      const partyName = collections.find((party) => party.id === collectionId)?.title;
      setNotice(collectionId
        ? `${item.title} added to ${partyName ?? 'the party'} and remains in All Gifts.`
        : `${item.title} moved to General Gifts and remains in All Gifts.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gift party assignment could not be saved.');
    } finally {
      setBusyId('');
    }
  };

  const createGift = async () => {
    const title = giftTitle.trim();
    const slug = slugify(title);
    const price = Number(coinPrice);
    if (title.length < 2 || !slug) { setError('Enter a valid gift title.'); return; }
    if (!Number.isSafeInteger(price) || price <= 0) { setError('Coin price must be a positive whole number.'); return; }
    if (!modelFiles.length) { setError('Choose a GLB or OBJ 3D model first.'); return; }

    setSaving(true); setError(''); setNotice('');
    let uploadedModelPaths: string[] = [];
    let previewPath: string | null = null;
    try {
      const stamp = Date.now().toString(36);
      const uploadedModel = await uploadModelAssets(modelFiles, slug, stamp);
      uploadedModelPaths = uploadedModel.uploadedPaths;

      if (previewFile) {
        const ext = extension(previewFile.name);
        const previewName = safeAssetFileName(previewFile.name);
        previewPath = 'catalog/' + slug + '/' + stamp + '-preview-' + previewName;
        await uploadAsset(previewFile, previewPath, modelAssetContentType(previewFile.name));
      }

      const { error: insertError } = await db.from('gift_catalog').insert({
        slug, title,
        description: giftDescription.trim(), coin_price: price, rarity,
        asset_path: uploadedModel.assetPath, asset_format: uploadedModel.assetFormat, preview_path: previewPath, is_published: false,
        is_featured: false, collection_id: null, created_by: userId, updated_by: userId,
      });
      if (insertError) throw insertError;

      setGiftTitle(''); setGiftDescription(''); setCoinPrice('');
      setRarity('common'); setModelFiles([]); setPreviewFile(null);
      setNotice('Gift uploaded as a draft. Publish it when ready, then add it to a Party from the Parties section.');
      await load();
    } catch (e) {
      if (uploadedModelPaths.length) await supabase.storage.from(BUCKET).remove(uploadedModelPaths);
      if (previewPath) await supabase.storage.from(BUCKET).remove([previewPath]);
      setError(getGiftErrorMessage(e, 'Gift could not be saved.'));
    } finally { setSaving(false); }
  };

  const togglePublished = async (item: Gift) => {
    setBusyId(item.id); setError(''); setNotice('');
    try {
      const { error: updateError } = await db.from('gift_catalog').update({
        is_published: !item.is_published, updated_by: userId, updated_at: new Date().toISOString(),
      }).eq('id', item.id);
      if (updateError) throw updateError;
      setGifts((current) => current.map((gift) => gift.id === item.id ? { ...gift, is_published: !gift.is_published } : gift));
      setNotice(item.is_published ? 'Gift moved to draft.' : 'Gift published in the store.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Publication status could not be changed.'); }
    finally { setBusyId(''); }
  };

  const beginEditGift = (item: Gift) => {
    setEditingGiftId(item.id);
    setEditGiftTitle(item.title);
    setEditGiftDescription(item.description ?? '');
    setEditCoinPrice(String(item.coin_price));
    setEditRarity(item.rarity);
    setEditModelFiles([]);
    setEditPreviewFile(null);
    setEditRemovePreview(false);
    setDeleteConfirmGiftId('');
    setError('');
    setNotice('');
  };

  const cancelEditGift = () => {
    setEditingGiftId('');
    setEditGiftTitle('');
    setEditGiftDescription('');
    setEditCoinPrice('');
    setEditRarity('common');
    setEditModelFiles([]);
    setEditPreviewFile(null);
    setEditRemovePreview(false);
  };

  const pickEditModelFiles = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;

      const selected = result.assets;
      const modelFilesSelected = selected.filter((asset) => ['glb', 'obj'].includes(extension(asset.name)));
      if (modelFilesSelected.length !== 1) {
        setError('Select exactly one .glb or .obj model. For OBJ, also select its .mtl and texture files together.');
        return;
      }

      const modelExtension = extension(modelFilesSelected[0].name);
      const allowedExtensions = modelExtension === 'glb'
        ? new Set(['glb'])
        : new Set(['obj', ...MODEL_COMPANION_EXTENSIONS]);
      if (selected.some((asset) => !allowedExtensions.has(extension(asset.name)))) {
        setError(modelExtension === 'glb'
          ? 'GLB upload accepts only one .glb file.'
          : 'OBJ packages may include an .obj, its .mtl file and PNG/JPG/WebP textures.');
        return;
      }

      const totalSize = selected.reduce((sum, asset) => sum + (asset.size ?? 0), 0);
      if (totalSize > MAX_MODEL_PACKAGE_BYTES) {
        setError('The complete 3D model package must be 100 MB or smaller.');
        return;
      }

      setEditModelFiles(selected.map((asset) => ({
        uri: asset.uri, name: asset.name, size: asset.size, mimeType: asset.mimeType, file: asset.file,
      })));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not choose the replacement 3D model files.'); }
  };

  const pickEditPreview = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['image/png', 'image/jpeg', 'image/webp'], multiple: false, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      if (!['png', 'jpg', 'jpeg', 'webp'].includes(extension(asset.name))) { setError('Preview must be PNG, JPG or WebP.'); return; }
      if (asset.size != null && asset.size > 12 * 1024 * 1024) { setError('Preview image must be 12 MB or smaller.'); return; }
      setEditPreviewFile({ uri: asset.uri, name: asset.name, size: asset.size, mimeType: asset.mimeType, file: asset.file });
      setEditRemovePreview(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not choose the replacement preview.'); }
  };

  const saveGiftEdits = async (item: Gift) => {
    const title = editGiftTitle.trim();
    const description = editGiftDescription.trim();
    const price = Number(editCoinPrice);
    if (title.length < 2 || title.length > 80) { setError('Gift name must be between 2 and 80 characters.'); return; }
    if (description.length > 700) { setError('Gift description must be 700 characters or fewer.'); return; }
    if (!Number.isSafeInteger(price) || price <= 0) { setError('Coin price must be a positive whole number.'); return; }

    setEditSaving(true);
    setError('');
    setNotice('');
    const uploadedPaths: string[] = [];
    const oldPreviewPaths: string[] = [];
    let oldModelAssetPath: string | null = null;
    let nextAssetPath = item.asset_path;
    let nextAssetFormat = item.asset_format;
    let nextPreviewPath = editRemovePreview ? null : item.preview_path;

    try {
      const stamp = Date.now().toString(36);
      if (editModelFiles.length) {
        const uploadedModel = await uploadModelAssets(editModelFiles, item.slug, stamp);
        nextAssetPath = uploadedModel.assetPath;
        nextAssetFormat = uploadedModel.assetFormat;
        uploadedPaths.push(...uploadedModel.uploadedPaths);
        oldModelAssetPath = item.asset_path;
      }
      if (editRemovePreview && item.preview_path) oldPreviewPaths.push(item.preview_path);
      if (editPreviewFile && !editRemovePreview) {
        const safeName = safeAssetFileName(editPreviewFile.name);
        nextPreviewPath = 'catalog/' + item.slug + '/' + stamp + '-preview-' + safeName;
        await uploadAsset(editPreviewFile, nextPreviewPath, modelAssetContentType(editPreviewFile.name));
        uploadedPaths.push(nextPreviewPath);
        if (item.preview_path) oldPreviewPaths.push(item.preview_path);
      }

      const { error: updateError } = await db.from('gift_catalog').update({
        title,
        description,
        coin_price: price,
        rarity: editRarity,
        asset_path: nextAssetPath,
        asset_format: nextAssetFormat,
        preview_path: nextPreviewPath,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      }).eq('id', item.id);
      if (updateError) throw updateError;

      setGifts((current) => current.map((gift) => gift.id === item.id
        ? { ...gift, title, description, coin_price: price, rarity: editRarity, asset_path: nextAssetPath, asset_format: nextAssetFormat, preview_path: nextPreviewPath }
        : gift));
      let cleanupFailed = false;
      if (oldModelAssetPath) {
        try { await removeModelAssets(oldModelAssetPath); } catch { cleanupFailed = true; }
      }
      if (oldPreviewPaths.length) {
        const { error: cleanupError } = await supabase.storage.from(BUCKET).remove(oldPreviewPaths);
        if (cleanupError) cleanupFailed = true;
      }
      setNotice(cleanupFailed
        ? 'Gift updated. Some previous unused files could not be cleaned up, but the new model is active.'
        : title + ' updated successfully.');
      cancelEditGift();
    } catch (e) {
      if (uploadedPaths.length) await supabase.storage.from(BUCKET).remove(uploadedPaths);
      setError(getGiftErrorMessage(e, 'Gift changes could not be saved.'));
    } finally {
      setEditSaving(false);
    }
  };

  const deleteGift = async (item: Gift) => {
    setDeletingGiftId(item.id);
    setError('');
    setNotice('');
    try {
      const { error: hideError } = await db.from('gift_catalog').update({
        is_published: false,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      }).eq('id', item.id);
      if (hideError) throw hideError;

      setGifts((current) => current.map((gift) => gift.id === item.id ? { ...gift, is_published: false } : gift));

      const { data: deleted, error: deleteError } = await db.from('gift_catalog')
        .delete()
        .eq('id', item.id)
        .select('id')
        .maybeSingle();

      if (deleteError) {
        const code = (deleteError as { code?: string }).code;
        if (code === '23503' || /foreign key|still referenced/i.test(deleteError.message ?? '')) {
          setDeleteConfirmGiftId('');
          setNotice(item.title + ' was removed from the public store. Existing owner inventories or Secret Codes still reference it, so its catalogue record and 3D files were safely retained as a draft.');
          return;
        }
        throw deleteError;
      }
      if (!deleted?.id) throw new Error('Gift could not be deleted. It may already have been removed.');

      let storageCleanupFailed = false;
      try { await removeModelAssets(item.asset_path); } catch { storageCleanupFailed = true; }
      if (item.preview_path) {
        const { error: previewCleanupError } = await supabase.storage.from(BUCKET).remove([item.preview_path]);
        if (previewCleanupError) storageCleanupFailed = true;
      }
      setNotice(storageCleanupFailed
        ? item.title + ' was deleted from the catalogue. Some unused storage files could not be cleaned up.'
        : item.title + ' deleted from the gift catalogue.');
      setGifts((current) => current.filter((gift) => gift.id !== item.id));
      setDeleteConfirmGiftId('');
      if (editingGiftId === item.id) cancelEditGift();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gift could not be deleted.');
    } finally {
      setDeletingGiftId('');
    }
  };

  const createSecretCode = async () => {
    const codeName = secretCodeName.trim();
    if (codeName.length < 2 || codeName.length > 80) {
      setError('Code name must be between 2 and 80 characters.');
      return;
    }
    const coins = rewardType === 'gift' ? 0 : Number(rewardCoins);
    const giftId = rewardType === 'coins' ? null : rewardGiftId;
    if (rewardType !== 'gift' && (!Number.isSafeInteger(coins) || coins <= 0)) {
      setError('Coin reward must be a positive whole number.');
      return;
    }
    if (rewardType !== 'coins' && !giftId) {
      setError('Choose a Gift for this Secret Code.');
      return;
    }
    const validity = Number(validForDays);
    if (![0, 7, 30, 90, 365].includes(validity)) {
      setError('Choose a valid code expiry.');
      return;
    }

    setSecretCodeWorking(true);
    setError('');
    setNotice('');
    setGeneratedCode('');
    try {
      const { data, error: createError } = await supabase.functions.invoke('lumo-secret-codes', {
        body: {
          action: 'create',
          name: codeName,
          reward_type: rewardType,
          coin_amount: coins,
          gift_id: giftId,
          valid_for_days: validity,
        },
      });
      if (createError) throw createError;
      if (!data?.success || typeof data.code !== 'string' || !data.secretCode?.id) {
        throw new Error(data?.error ?? 'Secret Code could not be created.');
      }
      setGeneratedCode(data.code);
      setSecretCodeName('');
      setNotice('Secret Code created. Copy it now — the full code is shown only once.');
      setSecretCodes((current) => [data.secretCode as SecretCode, ...current]);
      setSecretCodeStats((current) => current ? { ...current, total_codes: Number(current.total_codes) + 1, active_codes: Number(current.active_codes) + 1 } : current);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Secret Code could not be created.');
    } finally {
      setSecretCodeWorking(false);
    }
  };

  const revokeSecretCode = async (id: string) => {
    setBusyCodeId(id);
    setError('');
    setNotice('');
    try {
      const { data, error: revokeError } = await supabase.functions.invoke('lumo-secret-codes', {
        body: { action: 'revoke', id },
      });
      if (revokeError) throw revokeError;
      if (!data?.success) throw new Error(data?.error ?? 'Secret Code could not be revoked.');
      setSecretCodes((current) => current.map((item) => item.id === id
        ? { ...item, is_active: false, revoked_at: new Date().toISOString() }
        : item));
      setSecretCodeStats((current) => current ? { ...current, active_codes: Math.max(0, Number(current.active_codes) - 1) } : current);
      setNotice('Secret Code has been revoked. Unused redemptions are blocked.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Secret Code could not be revoked.');
    } finally {
      setBusyCodeId('');
    }
  };

  const deleteSecretCode = async (item: SecretCode) => {
    setDeletingCodeId(item.id);
    setError('');
    setNotice('');
    try {
      const { data, error: deleteError } = await supabase.functions.invoke('lumo-secret-codes', {
        body: { action: 'delete', id: item.id },
      });
      if (deleteError) throw deleteError;

      if (data?.code_revoked) {
        const revokedAt = new Date().toISOString();
        setSecretCodes((current) => current.map((code) => code.id === item.id
          ? { ...code, is_active: false, revoked_at: code.revoked_at ?? revokedAt }
          : code));
        if (data.was_active) {
          setSecretCodeStats((current) => current
            ? { ...current, active_codes: Math.max(0, Number(current.active_codes) - 1) }
            : current);
        }
        setDeleteConfirmCodeId('');
        setError(data.error ?? 'The code was revoked, but its redemption history prevents permanent deletion.');
        return;
      }

      if (!data?.success) {
        throw new Error(data?.error ?? 'Secret Code could not be deleted.');
      }

      setSecretCodes((current) => current.filter((code) => code.id !== item.id));
      setSecretCodeStats((current) => current ? {
        ...current,
        total_codes: Math.max(0, Number(current.total_codes) - 1),
        active_codes: Math.max(0, Number(current.active_codes) - (data.was_active ? 1 : 0)),
      } : current);
      setDeleteConfirmCodeId('');
      setNotice('Secret Code permanently deleted.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Secret Code could not be deleted.');
    } finally {
      setDeletingCodeId('');
    }
  };

  const selectedParty = collections.find((item) => item.id === selectedCollectionId) ?? null;
  const selectedPartyExpired = !!selectedParty?.expires_at && new Date(selectedParty.expires_at).getTime() <= Date.now();
  const selectedPartyGifts = selectedParty ? gifts.filter((gift) => gift.collection_id === selectedParty.id) : [];
  const partyGiftQuery = partyGiftSearch.trim().toLowerCase();
  const partyGiftCandidates = selectedParty
    ? gifts.filter((gift) => gift.collection_id !== selectedParty.id && (!partyGiftQuery || `${gift.title} ${gift.slug}`.toLowerCase().includes(partyGiftQuery)))
      .slice(0, partyGiftQuery ? 50 : 8)
    : [];

  if (!loading && !canManage) {
    return (
      <View style={lumoStyles.denied}>
        <Ionicons name="lock-closed-outline" size={30} color={colors.accentStrong} />
        <Text style={lumoStyles.deniedTitle}>Access restricted</Text>
        <Text style={lumoStyles.help}>Only LUMO Owner, Developer or Admin accounts can manage virtual gifts.</Text>
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/' as never)} style={lumoStyles.actionButton}><Text style={lumoStyles.actionButtonText}>Go back</Text></Pressable>
      </View>
    );
  }

  return (
    <View style={lumoStyles.root}>
      <ScrollView contentContainerStyle={lumoStyles.content} keyboardShouldPersistTaps="handled">
        <View style={lumoStyles.container}>
          <View style={lumoStyles.header}>
            <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/' as never)} style={lumoStyles.back}><Ionicons name="arrow-back" size={18} color={colors.text} /></Pressable>
            <View style={lumoStyles.headerCopy}><Text style={lumoStyles.eyebrow}>LUMO / PLATFORM TOOLS</Text><Text style={lumoStyles.title}>Gift management</Text></View>
            <View style={lumoStyles.staff}><Ionicons name="shield-checkmark" size={12} color={colors.success} /><Text style={lumoStyles.staffText}>STAFF</Text></View>
          </View>

          {error ? <View style={lumoStyles.message}><Ionicons name="alert-circle-outline" size={16} color={colors.danger} /><Text style={lumoStyles.error}>{error}</Text></View> : null}
          {notice ? <View style={lumoStyles.message}><Ionicons name="checkmark-circle-outline" size={16} color={colors.success} /><Text style={lumoStyles.notice}>{notice}</Text></View> : null}

          {loading ? <View style={lumoStyles.loading}><ActivityIndicator color={colors.accentStrong} /></View> : <>
            <View style={lumoStyles.sectionNav}>
              {([
                { id: 'gifts', label: 'GIFTS', count: gifts.length, icon: 'gift-outline' },
                { id: 'parties', label: 'PARTIES', count: collections.length, icon: 'albums-outline' },
                { id: 'codes', label: 'SECRET CODES', count: secretCodes.length, icon: 'key-outline' },
              ] as const).map((tab) => (
                <Pressable key={tab.id} onPress={() => setManagerSection(tab.id)} style={[lumoStyles.sectionTab, managerSection === tab.id && lumoStyles.sectionTabActive]}>
                  <View style={lumoStyles.sectionTabTop}>
                    <Ionicons name={tab.icon} size={17} color={managerSection === tab.id ? colors.accentStrong : colors.muted} />
                    <Text style={[lumoStyles.sectionTabCount, managerSection === tab.id && lumoStyles.sectionTabCountActive]}>{tab.count.toLocaleString('en-US')}</Text>
                  </View>
                  <Text style={[lumoStyles.sectionTabLabel, managerSection === tab.id && lumoStyles.sectionTabLabelActive]}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>

            {managerSection === 'parties' ? (
            <View style={lumoStyles.panel}>
              <Text style={lumoStyles.panelEyebrow}>01 / COLLECTIONS</Text>
              <Text style={lumoStyles.panelTitle}>Create a party</Text>
              <Text style={lumoStyles.help}>Create a party, then attach one or more 3D gifts to it. Every published gift stays in All Gifts too, even when its party expires or is deleted.</Text>
              <Text style={lumoStyles.fieldLabel}>PARTY NAME</Text>
              <TextInput value={collectionTitle} onChangeText={setCollectionTitle} maxLength={80} placeholder="e.g. Thanksgiving / Turkey Day 2026" placeholderTextColor={colors.dim} style={lumoStyles.input} />
              <Text style={lumoStyles.fieldLabel}>DESCRIPTION</Text>
              <TextInput value={collectionDescription} onChangeText={setCollectionDescription} maxLength={500} multiline placeholder="Describe this party" placeholderTextColor={colors.dim} style={[lumoStyles.input, lumoStyles.multiline]} />
              <Text style={lumoStyles.fieldLabel}>AUTO-ARCHIVE DATE · OPTIONAL</Text>
              <TextInput value={collectionExpiresOn} onChangeText={setCollectionExpiresOn} maxLength={10} placeholder="YYYY-MM-DD · blank means no expiry" placeholderTextColor={colors.dim} style={lumoStyles.input} />
              <Text style={lumoStyles.fileMeta}>After this date, the party filter disappears. Its gifts remain published in All Gifts and existing inventories.</Text>
              <Pressable disabled={collectionSaving} onPress={() => void createCollection()} style={[lumoStyles.actionButton, collectionSaving && lumoStyles.disabled]}>
                {collectionSaving ? <ActivityIndicator color={colors.bg} size="small" /> : <Ionicons name="albums-outline" size={16} color={colors.bg} />}
                <Text style={lumoStyles.actionButtonText}>{collectionSaving ? 'Creating party…' : 'Create party'}</Text>
              </Pressable>
              {collections.length ? (
                <View style={lumoStyles.collectionList}>
                  <Text style={lumoStyles.fileMeta}>{collections.length} COLLECTIONS READY</Text>
                  {collections.map((collection) => {
                    const expired = !!collection.expires_at && new Date(collection.expires_at).getTime() <= Date.now();
                    const isOpen = selectedCollectionId === collection.id;
                    const partyGifts = gifts.filter((gift) => gift.collection_id === collection.id);
                    const query = partyGiftSearch.trim().toLowerCase();
                    const availableGifts = gifts
                      .filter((gift) => gift.collection_id !== collection.id && (!query || `${gift.title} ${gift.slug}`.toLowerCase().includes(query)))
                      .slice(0, query ? 50 : 6);
                    return (
                      <View key={collection.id} style={[lumoStyles.collectionCard, isOpen && lumoStyles.collectionCardActive]}>
                        <View style={lumoStyles.collectionCardHeader}>
                          <Pressable
                            onPress={() => { setSelectedCollectionId(isOpen ? '' : collection.id); setPartyGiftSearch(''); }}
                            style={lumoStyles.collectionSelect}
                            accessibilityRole="button"
                            accessibilityLabel={`Open ${collection.title} party`}
                          >
                            <View style={[lumoStyles.partyIconBox, isOpen && lumoStyles.partyIconBoxActive]}>
                              <Ionicons name="albums-outline" size={18} color={isOpen ? colors.accentStrong : colors.muted} />
                            </View>
                            <View style={lumoStyles.collectionRowCopy}>
                              <Text style={lumoStyles.collectionRowTitle}>{collection.title}</Text>
                              <Text style={lumoStyles.fileMeta} numberOfLines={2}>{collection.description || 'No party description'}</Text>
                              <Text style={lumoStyles.fileMeta}>
                                ADDED {new Date(collection.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                                {' · '}{expired ? 'EXPIRED' : collection.expires_at ? `UNTIL ${new Date(collection.expires_at).toLocaleDateString()}` : 'NO EXPIRY'}
                              </Text>
                            </View>
                            <View style={[lumoStyles.partyGiftCount, isOpen && lumoStyles.partyGiftCountActive]}>
                              <Text style={[lumoStyles.partyGiftCountValue, isOpen && lumoStyles.partyGiftCountValueActive]}>{partyGifts.length}</Text>
                              <Text style={[lumoStyles.partyGiftCountLabel, isOpen && lumoStyles.partyGiftCountLabelActive]}>GIFTS</Text>
                            </View>
                            <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={17} color={isOpen ? colors.accentStrong : colors.muted} />
                          </Pressable>
                          {deleteConfirmCollectionId === collection.id ? (
                            <View style={lumoStyles.deleteConfirm}>
                              <Text style={lumoStyles.deleteConfirmLabel}>Delete party? Gifts stay.</Text>
                              <View style={lumoStyles.deleteConfirmActions}>
                                <Pressable disabled={deletingCollectionId === collection.id} onPress={() => setDeleteConfirmCollectionId('')} style={lumoStyles.deleteCancelButton}>
                                  <Text style={lumoStyles.deleteCancelText}>Cancel</Text>
                                </Pressable>
                                <Pressable disabled={deletingCollectionId === collection.id} onPress={() => void deleteCollection(collection)} style={lumoStyles.deleteConfirmButton}>
                                  {deletingCollectionId === collection.id ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={lumoStyles.deleteConfirmText}>Delete</Text>}
                                </Pressable>
                              </View>
                            </View>
                          ) : (
                            <Pressable onPress={() => setDeleteConfirmCollectionId(collection.id)} style={lumoStyles.collectionDeleteButton} accessibilityRole="button" accessibilityLabel={`Delete ${collection.title} party`}>
                              <Ionicons name="trash-outline" size={15} color={colors.danger} />
                            </Pressable>
                          )}
                        </View>

                        {isOpen ? (
                          <View style={lumoStyles.partyCardDetails}>
                            <View style={lumoStyles.partyCardDetailHeading}>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Text style={lumoStyles.partyCardDetailTitle}>Manage {collection.title}</Text>
                                <Text style={lumoStyles.fileMeta}>This Party has its own gift list. Gifts also remain in All Gifts.</Text>
                              </View>
                              <Pressable onPress={() => setSelectedCollectionId('')} style={lumoStyles.partyCloseButton} accessibilityRole="button" accessibilityLabel="Close party details">
                                <Ionicons name="chevron-up" size={17} color={colors.accentStrong} />
                              </Pressable>
                            </View>

                            {expired ? (
                              <View style={lumoStyles.partyExpiredNotice}>
                                <Ionicons name="time-outline" size={15} color={colors.accentStrong} />
                                <Text style={lumoStyles.partyExpiredText}>This party has expired. You can review or remove its gifts, but cannot add new ones.</Text>
                              </View>
                            ) : (
                              <>
                                <Text style={lumoStyles.fieldLabel}>ADD FROM GIFT CATALOGUE</Text>
                                <TextInput
                                  value={partyGiftSearch}
                                  onChangeText={setPartyGiftSearch}
                                  placeholder="Search gifts by name…"
                                  placeholderTextColor={colors.dim}
                                  style={lumoStyles.input}
                                />
                                {!query && availableGifts.length > 0 ? <Text style={lumoStyles.fileMeta}>Showing the 6 newest gifts. Search to find another.</Text> : null}
                              </>
                            )}

                            <View style={lumoStyles.partyGiftList}>
                              <Text style={lumoStyles.fieldLabel}>THIS PARTY · {partyGifts.length} GIFTS</Text>
                              {partyGifts.length ? partyGifts.map((item) => {
                                const modelUrl = supabase.storage.from(BUCKET).getPublicUrl(item.asset_path).data.publicUrl;
                                const posterUrl = item.preview_path ? supabase.storage.from(BUCKET).getPublicUrl(item.preview_path).data.publicUrl : null;
                                return (
                                  <View key={item.id} style={lumoStyles.partyGiftRow}>
                                    <GiftModelViewer uri={modelUrl} posterUri={posterUrl} style={lumoStyles.partyGiftThumb} label={item.title} />
                                    <View style={lumoStyles.partyGiftCopy}>
                                      <Text style={lumoStyles.giftTitle} numberOfLines={1}>{item.title}</Text>
                                      <Text style={lumoStyles.giftMeta}>{item.coin_price.toLocaleString('en-US')} COINS · {item.is_published ? 'LIVE IN ALL GIFTS' : 'DRAFT'}</Text>
                                    </View>
                                    <Pressable disabled={busyId === item.id} onPress={() => void assignGiftToCollection(item, null)} style={lumoStyles.partyRemoveButton}>
                                      {busyId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <Text style={lumoStyles.partyRemoveText}>REMOVE</Text>}
                                    </Pressable>
                                  </View>
                                );
                              }) : (
                                <View style={lumoStyles.partyEmpty}>
                                  <Ionicons name="gift-outline" size={20} color={colors.dim} />
                                  <Text style={lumoStyles.emptyTitle}>No gifts in this party yet</Text>
                                  <Text style={lumoStyles.fileMeta}>Add a gift from the catalogue below.</Text>
                                </View>
                              )}
                            </View>

                            {!expired ? (
                              <View style={lumoStyles.partyGiftList}>
                                <View style={lumoStyles.partyAvailableHeading}>
                                  <Text style={lumoStyles.fieldLabel}>AVAILABLE TO ADD</Text>
                                  <Text style={lumoStyles.listCount}>{availableGifts.length} SHOWN</Text>
                                </View>
                                {availableGifts.length ? availableGifts.map((item) => {
                                  const modelUrl = supabase.storage.from(BUCKET).getPublicUrl(item.asset_path).data.publicUrl;
                                  const posterUrl = item.preview_path ? supabase.storage.from(BUCKET).getPublicUrl(item.preview_path).data.publicUrl : null;
                                  const currentPartyName = collections.find((candidate) => candidate.id === item.collection_id)?.title;
                                  return (
                                    <View key={item.id} style={lumoStyles.partyGiftRow}>
                                      <GiftModelViewer uri={modelUrl} posterUri={posterUrl} style={lumoStyles.partyGiftThumb} label={item.title} />
                                      <View style={lumoStyles.partyGiftCopy}>
                                        <Text style={lumoStyles.giftTitle} numberOfLines={1}>{item.title}</Text>
                                        <Text style={lumoStyles.giftMeta}>{item.coin_price.toLocaleString('en-US')} COINS · {item.is_published ? 'PUBLISHED' : 'DRAFT'}</Text>
                                        {currentPartyName ? <Text style={lumoStyles.partyMoveHint} numberOfLines={1}>Currently in {currentPartyName} · will move here</Text> : null}
                                      </View>
                                      <Pressable disabled={busyId === item.id} onPress={() => void assignGiftToCollection(item, collection.id)} style={lumoStyles.partyAddButton}>
                                        {busyId === item.id ? <ActivityIndicator size="small" color={colors.bg} /> : <><Ionicons name="add" size={14} color={colors.bg} /><Text style={lumoStyles.partyAddText}>ADD</Text></>}
                                      </Pressable>
                                    </View>
                                  );
                                }) : (
                                  <View style={lumoStyles.partyEmpty}>
                                    <Ionicons name="search-outline" size={20} color={colors.dim} />
                                    <Text style={lumoStyles.emptyTitle}>No matching gifts</Text>
                                    <Text style={lumoStyles.fileMeta}>Upload a gift in the Gifts tab, then return here.</Text>
                                  </View>
                                )}
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {false && selectedParty ? (
                <View style={lumoStyles.partyGiftManager}>
                  <View style={lumoStyles.secretListHeading}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={lumoStyles.panelTitle}>Party gifts</Text>
                      <Text style={lumoStyles.fileMeta}>Add existing catalogue gifts or remove them from this party.</Text>
                    </View>
                    <Text style={lumoStyles.listCount}>{selectedPartyGifts.length} IN PARTY</Text>
                  </View>

                  {selectedPartyExpired ? (
                    <View style={lumoStyles.partyExpiredNotice}>
                      <Ionicons name="time-outline" size={15} color={colors.accentStrong} />
                      <Text style={lumoStyles.partyExpiredText}>This party has expired. You can review or remove its gifts, but cannot add new ones.</Text>
                    </View>
                  ) : (
                    <>
                      <Text style={lumoStyles.fieldLabel}>FIND A GIFT TO ADD</Text>
                      <TextInput
                        value={partyGiftSearch}
                        onChangeText={setPartyGiftSearch}
                        placeholder="Search all gifts by name…"
                        placeholderTextColor={colors.dim}
                        style={lumoStyles.input}
                      />
                      {!partyGiftSearch.trim() && partyGiftCandidates.length > 0 ? (
                        <Text style={lumoStyles.fileMeta}>Showing the 8 newest options. Search to find another gift.</Text>
                      ) : null}
                    </>
                  )}

                  <View style={lumoStyles.partyGiftList}>
                    <Text style={lumoStyles.fieldLabel}>IN THIS PARTY · {selectedPartyGifts.length}</Text>
                    {selectedPartyGifts.length ? selectedPartyGifts.map((item) => {
                      const modelUrl = supabase.storage.from(BUCKET).getPublicUrl(item.asset_path).data.publicUrl;
                      const posterUrl = item.preview_path ? supabase.storage.from(BUCKET).getPublicUrl(item.preview_path).data.publicUrl : null;
                      return (
                        <View key={item.id} style={lumoStyles.partyGiftRow}>
                          <GiftModelViewer uri={modelUrl} posterUri={posterUrl} style={lumoStyles.partyGiftThumb} label={item.title} />
                          <View style={lumoStyles.partyGiftCopy}>
                            <Text style={lumoStyles.giftTitle} numberOfLines={1}>{item.title}</Text>
                            <Text style={lumoStyles.giftMeta}>{item.coin_price.toLocaleString('en-US')} COINS · {item.is_published ? 'LIVE IN ALL GIFTS' : 'DRAFT'}</Text>
                          </View>
                          <Pressable disabled={busyId === item.id} onPress={() => void assignGiftToCollection(item, null)} style={lumoStyles.partyRemoveButton}>
                            {busyId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <Text style={lumoStyles.partyRemoveText}>REMOVE</Text>}
                          </Pressable>
                        </View>
                      );
                    }) : (
                      <View style={lumoStyles.partyEmpty}>
                        <Ionicons name="gift-outline" size={20} color={colors.dim} />
                        <Text style={lumoStyles.emptyTitle}>No gifts in this party yet</Text>
                        <Text style={lumoStyles.fileMeta}>Choose a gift from the catalogue below.</Text>
                      </View>
                    )}
                  </View>

                  {!selectedPartyExpired ? (
                    <View style={lumoStyles.partyGiftList}>
                      <View style={lumoStyles.secretListHeading}>
                        <Text style={lumoStyles.fieldLabel}>AVAILABLE FROM CATALOGUE</Text>
                        <Text style={lumoStyles.listCount}>{partyGiftCandidates.length} FOUND</Text>
                      </View>
                      {partyGiftCandidates.length ? partyGiftCandidates.map((item) => {
                        const modelUrl = supabase.storage.from(BUCKET).getPublicUrl(item.asset_path).data.publicUrl;
                        const posterUrl = item.preview_path ? supabase.storage.from(BUCKET).getPublicUrl(item.preview_path).data.publicUrl : null;
                        const currentPartyName = collections.find((collection) => collection.id === item.collection_id)?.title;
                        return (
                          <View key={item.id} style={lumoStyles.partyGiftRow}>
                            <GiftModelViewer uri={modelUrl} posterUri={posterUrl} style={lumoStyles.partyGiftThumb} label={item.title} />
                            <View style={lumoStyles.partyGiftCopy}>
                              <Text style={lumoStyles.giftTitle} numberOfLines={1}>{item.title}</Text>
                              <Text style={lumoStyles.giftMeta}>{item.coin_price.toLocaleString('en-US')} COINS · {item.is_published ? 'PUBLISHED' : 'DRAFT'}</Text>
                              {currentPartyName ? <Text style={lumoStyles.partyMoveHint} numberOfLines={1}>Currently in {currentPartyName}</Text> : null}
                            </View>
                            <Pressable disabled={busyId === item.id} onPress={() => void assignGiftToCollection(item, selectedParty!.id)} style={lumoStyles.partyAddButton}>
                              {busyId === item.id ? <ActivityIndicator size="small" color={colors.bg} /> : <><Ionicons name="add" size={14} color={colors.bg} /><Text style={lumoStyles.partyAddText}>ADD</Text></>}
                            </Pressable>
                          </View>
                        );
                      }) : (
                        <View style={lumoStyles.partyEmpty}>
                          <Ionicons name="search-outline" size={20} color={colors.dim} />
                          <Text style={lumoStyles.emptyTitle}>No matching gifts</Text>
                          <Text style={lumoStyles.fileMeta}>Upload a gift in the Gifts tab, then return here to add it.</Text>
                          <Pressable onPress={() => setManagerSection('gifts')} style={lumoStyles.partyGoGiftsButton}>
                            <Text style={lumoStyles.partyGoGiftsText}>GO TO GIFTS</Text>
                            <Ionicons name="arrow-forward" size={13} color={colors.accentStrong} />
                          </Pressable>
                        </View>
                      )}
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={lumoStyles.partyEmpty}>
                  <Ionicons name="albums-outline" size={24} color={colors.dim} />
                  <Text style={lumoStyles.emptyTitle}>Select a party first</Text>
                  <Text style={lumoStyles.help}>Choose a party above to manage its gifts.</Text>
                </View>
              )}
            </View>
            ) : null}

            {managerSection === 'gifts' ? (
            <>
            <View style={lumoStyles.panel}>
              <Text style={lumoStyles.panelEyebrow}>01 / ADD GIFT</Text>
              <Text style={lumoStyles.panelTitle}>Add a virtual gift</Text>
              <Text style={lumoStyles.help}>Upload one GLB file, or one OBJ model with its matching MTL and texture files. Select all OBJ companion files together.</Text>
              <Text style={lumoStyles.fieldLabel}>GIFT NAME</Text>
              <TextInput value={giftTitle} onChangeText={setGiftTitle} placeholder="Gift name" placeholderTextColor={colors.dim} style={lumoStyles.input} />
              <Text style={lumoStyles.fieldLabel}>DESCRIPTION</Text>
              <TextInput value={giftDescription} onChangeText={setGiftDescription} multiline placeholder="Describe the gift" placeholderTextColor={colors.dim} style={[lumoStyles.input, lumoStyles.multiline]} />
              <View style={lumoStyles.giftWorkflowHint}>
                <Ionicons name="albums-outline" size={15} color={colors.accentStrong} />
                <Text style={lumoStyles.giftWorkflowHintText}>Upload gifts here. Assign them to a Party separately in the Parties tab.</Text>
              </View>
              <Text style={lumoStyles.fieldLabel}>PRICE · LUMO COINS</Text>
              <TextInput value={coinPrice} onChangeText={(value) => setCoinPrice(value.replace(/[^0-9]/g, '').slice(0, 12))} keyboardType="number-pad" placeholder="Coin price" placeholderTextColor={colors.dim} style={lumoStyles.input} />
              <Text style={lumoStyles.fieldLabel}>RARITY</Text>
              <View style={lumoStyles.chips}>{rarities.map((item) => <Pressable key={item} onPress={() => setRarity(item)} style={[lumoStyles.chip, rarity === item && lumoStyles.chipActive]}><Text style={[lumoStyles.chipText, rarity === item && lumoStyles.chipTextActive]}>{item.toUpperCase()}</Text></Pressable>)}</View>
              <Text style={lumoStyles.fieldLabel}>3D MODEL · GLB OR OBJ</Text>
              <Pressable onPress={() => void pickModelFiles()} style={lumoStyles.filePicker}>
                <Ionicons name="cube-outline" size={19} color={colors.accentStrong} />
                <View style={lumoStyles.fileCopy}>
                  <Text style={lumoStyles.fileTitle}>{modelFiles.find((file) => ['glb', 'obj'].includes(extension(file.name)))?.name ?? 'Choose a GLB or OBJ model'}</Text>
                  <Text style={lumoStyles.fileMeta}>{modelFiles.length > 1 ? 'OBJ package · ' + modelFiles.length + ' files selected' : modelFiles[0] ? extension(modelFiles[0].name).toUpperCase() + ' · ' + (modelFiles[0].size ? (modelFiles[0].size / 1048576).toFixed(1) + ' MB' : 'size unknown') : 'GLB or OBJ · maximum package size 100 MB'}</Text>
                </View>
                <Ionicons name="folder-open-outline" size={17} color={colors.muted} />
              </Pressable>
              <Text style={lumoStyles.fieldLabel}>PREVIEW IMAGE · OPTIONAL</Text>
              <Pressable onPress={() => void pickPreview()} style={lumoStyles.filePicker}>
                {previewFile ? <Image source={{ uri: previewFile.uri }} style={lumoStyles.previewThumb} /> : <Ionicons name="image-outline" size={19} color={colors.accentStrong} />}
                <View style={lumoStyles.fileCopy}><Text style={lumoStyles.fileTitle}>{previewFile?.name ?? 'Choose preview image'}</Text><Text style={lumoStyles.fileMeta}>PNG, JPG or WebP · maximum 12 MB</Text></View>
                <Ionicons name="folder-open-outline" size={17} color={colors.muted} />
              </Pressable>
              <Pressable disabled={saving} onPress={() => void createGift()} style={[lumoStyles.actionButton, saving && lumoStyles.disabled]}>
                {saving ? <ActivityIndicator color={colors.bg} size="small" /> : <Ionicons name="cloud-upload-outline" size={16} color={colors.bg} />}
                <Text style={lumoStyles.actionButtonText}>{saving ? 'Uploading…' : 'Upload gift as draft'}</Text>
              </Pressable>
            </View>

            <View style={lumoStyles.listHeader}><View><Text style={lumoStyles.panelEyebrow}>02 / PUBLISH</Text><Text style={lumoStyles.panelTitle}>Gift catalogue</Text></View><Text style={lumoStyles.listCount}>{gifts.length} ITEMS</Text></View>
            {gifts.length ? gifts.map((item) => {
              const modelUrl = supabase.storage.from(BUCKET).getPublicUrl(item.asset_path).data.publicUrl;
              const posterUrl = item.preview_path ? supabase.storage.from(BUCKET).getPublicUrl(item.preview_path).data.publicUrl : null;
              return (
                <View key={item.id} style={lumoStyles.giftCard}>
                  <View style={lumoStyles.giftRow}>
                    <GiftModelViewer uri={modelUrl} posterUri={posterUrl} style={lumoStyles.modelThumb} label={item.title} />
                    <View style={lumoStyles.giftInfo}>
                      <Text style={lumoStyles.giftTitle} numberOfLines={1}>{item.title}</Text>
                      <Text style={lumoStyles.giftMeta}>{item.coin_price.toLocaleString('en-US')} COINS · {item.rarity.toUpperCase()}</Text>
                      <Text style={lumoStyles.giftMeta} numberOfLines={1}>PARTY · {collections.find((collection) => collection.id === item.collection_id)?.title ?? 'GENERAL GIFT'}</Text>
                      <Text style={lumoStyles.giftMeta}>ADDED · {new Date(item.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                      <Text style={lumoStyles.giftMeta} numberOfLines={1}>{item.slug}</Text>
                    </View>
                    <View style={lumoStyles.statusBlock}>
                      <Text style={lumoStyles.status}>{item.is_published ? 'LIVE' : 'DRAFT'}</Text>
                      <Pressable disabled={busyId === item.id} onPress={() => void togglePublished(item)} style={lumoStyles.publishButton}>
                        {busyId === item.id ? <ActivityIndicator color={colors.accentStrong} size="small" /> : <Text style={lumoStyles.publishText}>{item.is_published ? 'Unpublish' : 'Publish'}</Text>}
                      </Pressable>
                    </View>
                  </View>

                  <View style={lumoStyles.giftCardActions}>
                    <Pressable disabled={editSaving || deletingGiftId === item.id} onPress={() => beginEditGift(item)} style={lumoStyles.giftEditButton} accessibilityRole="button" accessibilityLabel={"Edit " + item.title}>
                      <Ionicons name="create-outline" size={14} color={colors.accentStrong} />
                      <Text style={lumoStyles.giftEditButtonText}>EDIT</Text>
                    </Pressable>
                    <Pressable
                      disabled={deletingGiftId === item.id || editSaving}
                      onPress={() => { cancelEditGift(); setDeleteConfirmGiftId(item.id); setError(''); setNotice(''); }}
                      style={lumoStyles.giftDeleteButton}
                      accessibilityRole="button"
                      accessibilityLabel={"Delete " + item.title}
                    >
                      {deletingGiftId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <><Ionicons name="trash-outline" size={14} color={colors.danger} /><Text style={lumoStyles.giftDeleteButtonText}>DELETE</Text></>}
                    </Pressable>
                  </View>

                  {deleteConfirmGiftId === item.id ? (
                    <View style={lumoStyles.giftDeleteConfirm}>
                      <Text style={lumoStyles.giftDeleteConfirmText}>
                        Remove {item.title} from the store? If members or Secret Codes already reference it, LUMO will keep its record and existing 3D files safely as a draft.
                      </Text>
                      <View style={lumoStyles.giftDeleteConfirmActions}>
                        <Pressable disabled={deletingGiftId === item.id} onPress={() => setDeleteConfirmGiftId('')} style={lumoStyles.deleteCancelButton}>
                          <Text style={lumoStyles.deleteCancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable disabled={deletingGiftId === item.id} onPress={() => void deleteGift(item)} style={lumoStyles.deleteConfirmButton}>
                          {deletingGiftId === item.id ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={lumoStyles.deleteConfirmText}>Remove gift</Text>}
                        </Pressable>
                      </View>
                    </View>
                  ) : null}

                  {editingGiftId === item.id ? (
                    <View style={lumoStyles.giftEditPanel}>
                      <View style={lumoStyles.giftEditHeader}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={lumoStyles.panelEyebrow}>GIFT CATALOGUE / EDIT</Text>
                          <Text style={lumoStyles.giftEditTitle}>Edit {item.title}</Text>
                        </View>
                        <Pressable onPress={cancelEditGift} style={lumoStyles.giftEditClose} accessibilityRole="button" accessibilityLabel="Close edit gift">
                          <Ionicons name="close" size={17} color={colors.muted} />
                        </Pressable>
                      </View>

                      <Text style={lumoStyles.fieldLabel}>GIFT NAME</Text>
                      <TextInput value={editGiftTitle} onChangeText={setEditGiftTitle} maxLength={80} placeholder="Gift name" placeholderTextColor={colors.dim} style={lumoStyles.input} />
                      <Text style={lumoStyles.fieldLabel}>DESCRIPTION</Text>
                      <TextInput value={editGiftDescription} onChangeText={setEditGiftDescription} maxLength={700} multiline placeholder="Describe the gift" placeholderTextColor={colors.dim} style={[lumoStyles.input, lumoStyles.multiline]} />
                      <Text style={lumoStyles.fieldLabel}>PRICE · LUMO COINS</Text>
                      <TextInput value={editCoinPrice} onChangeText={(value) => setEditCoinPrice(value.replace(/[^0-9]/g, '').slice(0, 12))} keyboardType="number-pad" placeholder="Coin price" placeholderTextColor={colors.dim} style={lumoStyles.input} />
                      <Text style={lumoStyles.fieldLabel}>RARITY</Text>
                      <View style={lumoStyles.chips}>
                        {rarities.map((value) => (
                          <Pressable key={value} onPress={() => setEditRarity(value)} style={[lumoStyles.chip, editRarity === value && lumoStyles.chipActive]}>
                            <Text style={[lumoStyles.chipText, editRarity === value && lumoStyles.chipTextActive]}>{value.toUpperCase()}</Text>
                          </Pressable>
                        ))}
                      </View>

                      <Text style={lumoStyles.fieldLabel}>REPLACE 3D MODEL · OPTIONAL</Text>
                      <Pressable onPress={() => void pickEditModelFiles()} style={lumoStyles.filePicker}>
                        <Ionicons name="cube-outline" size={19} color={colors.accentStrong} />
                        <View style={lumoStyles.fileCopy}>
                          <Text style={lumoStyles.fileTitle}>{editModelFiles.find((file) => ['glb', 'obj'].includes(extension(file.name)))?.name ?? item.asset_path.split('/').pop() ?? 'Current 3D model'}</Text>
                          <Text style={lumoStyles.fileMeta}>{editModelFiles.length > 1 ? 'OBJ package · ' + editModelFiles.length + ' files selected' : editModelFiles[0] ? 'New ' + extension(editModelFiles[0].name).toUpperCase() + ' model selected' : 'Choose a GLB or OBJ package · max 100 MB'}</Text>
                        </View>
                        <Ionicons name="folder-open-outline" size={17} color={colors.muted} />
                      </Pressable>

                      <Text style={lumoStyles.fieldLabel}>PREVIEW IMAGE · OPTIONAL</Text>
                      <Pressable onPress={() => void pickEditPreview()} style={lumoStyles.filePicker}>
                        {editPreviewFile ? <Image source={{ uri: editPreviewFile.uri }} style={lumoStyles.previewThumb} /> : posterUrl && !editRemovePreview ? <Image source={{ uri: posterUrl }} style={lumoStyles.previewThumb} /> : <Ionicons name="image-outline" size={19} color={colors.accentStrong} />}
                        <View style={lumoStyles.fileCopy}>
                          <Text style={lumoStyles.fileTitle}>{editPreviewFile?.name ?? (editRemovePreview ? 'Preview will be removed' : item.preview_path?.split('/').pop() ?? 'No preview image')}</Text>
                          <Text style={lumoStyles.fileMeta}>Choose PNG, JPG or WebP · max 12 MB</Text>
                        </View>
                        <Ionicons name="folder-open-outline" size={17} color={colors.muted} />
                      </Pressable>
                      {item.preview_path || editPreviewFile ? (
                        <Pressable onPress={() => { setEditPreviewFile(null); setEditRemovePreview(true); }} style={lumoStyles.giftPreviewRemove}>
                          <Ionicons name="close-circle-outline" size={14} color={colors.danger} />
                          <Text style={lumoStyles.giftPreviewRemoveText}>Remove preview image</Text>
                        </Pressable>
                      ) : null}

                      <View style={lumoStyles.giftEditActions}>
                        <Pressable disabled={editSaving} onPress={cancelEditGift} style={lumoStyles.giftEditCancel}>
                          <Text style={lumoStyles.giftEditCancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable disabled={editSaving} onPress={() => void saveGiftEdits(item)} style={[lumoStyles.actionButton, editSaving && lumoStyles.disabled]}>
                          {editSaving ? <ActivityIndicator color={colors.bg} size="small" /> : <Ionicons name="save-outline" size={15} color={colors.bg} />}
                          <Text style={lumoStyles.actionButtonText}>{editSaving ? 'Saving…' : 'Save changes'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            }) : <View style={lumoStyles.empty}><Ionicons name="cube-outline" size={24} color={colors.dim} /><Text style={lumoStyles.emptyTitle}>No gifts uploaded yet</Text><Text style={lumoStyles.help}>Create the first item above. It will remain a draft until published.</Text></View>}
            </>
            ) : null}

            {managerSection === 'codes' ? (
            <View style={lumoStyles.secretPanel}>
              <View style={lumoStyles.secretPanelHeader}>
                <View style={lumoStyles.secretIcon}>
                  <Ionicons name="key-outline" size={20} color={colors.accentStrong} />
                </View>
                <View style={lumoStyles.secretHeaderCopy}>
                  <Text style={lumoStyles.panelEyebrow}>03 / REWARDS</Text>
                  <Text style={lumoStyles.panelTitle}>Secret Codes</Text>
                </View>
                <Text style={lumoStyles.secretCount}>{secretCodes.length} CODES</Text>
              </View>
              <Text style={lumoStyles.help}>Create a reward code for LUMO members. Full codes remain visible in this staff-only list for Owner, Developer and Admin.</Text>

              <Text style={lumoStyles.fieldLabel}>CODE NAME</Text>
              <TextInput
                value={secretCodeName}
                onChangeText={(value) => setSecretCodeName(value.slice(0, 80))}
                maxLength={80}
                placeholder="Enter a campaign name"
                placeholderTextColor={colors.dim}
                style={lumoStyles.input}
              />

              <Text style={lumoStyles.fieldLabel}>REWARD TYPE</Text>
              <View style={lumoStyles.chips}>
                {([
                  ['coins', 'COINS'],
                  ['gift', 'GIFT'],
                  ['combo', 'COINS + GIFT'],
                ] as const).map(([value, label]) => (
                  <Pressable key={value} onPress={() => setRewardType(value)} style={[lumoStyles.chip, rewardType === value && lumoStyles.chipActive]}>
                    <Text style={[lumoStyles.chipText, rewardType === value && lumoStyles.chipTextActive]}>{label}</Text>
                  </Pressable>
                ))}
              </View>

              {rewardType !== 'gift' ? (
                <>
                  <Text style={lumoStyles.fieldLabel}>LUMO COINS TO AWARD</Text>
                  <TextInput
                    value={rewardCoins}
                    onChangeText={(value) => setRewardCoins(value.replace(/[^0-9]/g, '').slice(0, 10))}
                    keyboardType="number-pad"
                    placeholder="Coin amount"
                    placeholderTextColor={colors.dim}
                    style={lumoStyles.input}
                  />
                </>
              ) : null}

              {rewardType !== 'coins' ? (
                <>
                  <Text style={lumoStyles.fieldLabel}>GIFT REWARD</Text>
                  <View style={lumoStyles.secretGiftChoices}>
                    {gifts.filter((gift) => gift.is_published).map((gift) => (
                      <Pressable
                        key={gift.id}
                        onPress={() => setRewardGiftId(gift.id)}
                        style={[lumoStyles.secretGiftChoice, rewardGiftId === gift.id && lumoStyles.secretGiftChoiceActive]}
                      >
                        <Ionicons
                          name={rewardGiftId === gift.id ? 'checkmark-circle' : 'gift-outline'}
                          size={16}
                          color={rewardGiftId === gift.id ? colors.accentStrong : colors.muted}
                        />
                        <Text numberOfLines={1} style={[lumoStyles.secretGiftName, rewardGiftId === gift.id && lumoStyles.secretGiftNameActive]}>{gift.title}</Text>
                        <Text style={lumoStyles.secretGiftPrice}>{gift.coin_price.toLocaleString('en-US')} C</Text>
                      </Pressable>
                    ))}
                    {!gifts.some((gift) => gift.is_published) ? <Text style={lumoStyles.fileMeta}>Publish a Gift in the Store before creating Gift Codes.</Text> : null}
                  </View>
                </>
              ) : null}

              <Text style={lumoStyles.fileMeta}>Unlimited total uses · Each LUMO account can redeem this code once.</Text>

              <Text style={lumoStyles.fieldLabel}>CODE EXPIRY</Text>
              <View style={lumoStyles.chips}>
                {([
                  ['7', '7 DAYS'],
                  ['30', '30 DAYS'],
                  ['90', '90 DAYS'],
                  ['365', '1 YEAR'],
                  ['0', 'NEVER'],
                ] as const).map(([value, label]) => (
                  <Pressable key={value} onPress={() => setValidForDays(value)} style={[lumoStyles.chip, validForDays === value && lumoStyles.chipActive]}>
                    <Text style={[lumoStyles.chipText, validForDays === value && lumoStyles.chipTextActive]}>{label}</Text>
                  </Pressable>
                ))}
              </View>

              <Pressable
                disabled={secretCodeWorking || (rewardType !== 'coins' && !rewardGiftId)}
                onPress={() => void createSecretCode()}
                style={[lumoStyles.actionButton, (secretCodeWorking || (rewardType !== 'coins' && !rewardGiftId)) && lumoStyles.disabled]}
              >
                {secretCodeWorking ? <ActivityIndicator color={colors.bg} size="small" /> : <Ionicons name="key-outline" size={16} color={colors.bg} />}
                <Text style={lumoStyles.actionButtonText}>{secretCodeWorking ? 'Creating code…' : 'Generate Secret Code'}</Text>
              </Pressable>

              {generatedCode ? (
                <View style={lumoStyles.generatedCodeCard}>
                  <Text style={lumoStyles.generatedCodeLabel}>NEW CODE · COPY IT NOW</Text>
                  <Text selectable style={lumoStyles.generatedCodeValue}>{generatedCode}</Text>
                  <Text style={lumoStyles.fileMeta}>The full code is shown only once. Copy and store it securely; only a masked hint remains in the issued-codes list.</Text>
                </View>
              ) : null}

              <View style={lumoStyles.secretListHeading}>
                <Text style={lumoStyles.panelTitle}>Issued codes</Text>
                {secretCodeLoading ? <ActivityIndicator size="small" color={colors.accentStrong} /> : <Text style={lumoStyles.listCount}>{secretCodes.length} TOTAL</Text>}
              </View>

              {secretCodes.length ? secretCodes.map((item) => {
                const expired = !!item.expires_at && new Date(item.expires_at).getTime() <= Date.now();
                const exhausted = item.max_redemptions !== null && item.redemption_count >= item.max_redemptions;
                const active = item.is_active && !item.revoked_at && !expired && !exhausted;
                const giftName = gifts.find((gift) => gift.id === item.gift_id)?.title;
                const rewardLabel = [
                  item.coin_amount > 0 ? `${item.coin_amount.toLocaleString('en-US')} COINS` : '',
                  giftName ?? (item.gift_id ? 'GIFT' : ''),
                ].filter(Boolean).join(' + ');
                return (
                  <View key={item.id} style={lumoStyles.secretCodeRow}>
                    <View style={lumoStyles.secretCodeMain}>
                      <Text style={lumoStyles.secretCodeTitle} numberOfLines={2}>{item.name || 'Secret Code'}</Text>
                      <Text style={lumoStyles.secretCodeReward}>{rewardLabel}</Text>
                      <Text style={lumoStyles.secretCodeMeta}>Created by {item.created_by_username ? '@' + item.created_by_username : 'LUMO staff'}</Text>
                      <Text style={lumoStyles.secretCodeMeta}>
                        {item.redemption_count.toLocaleString('en-US')} / {item.max_redemptions === null ? '∞' : item.max_redemptions.toLocaleString('en-US')} used
                        {'  ·  '}
                        {item.expires_at ? new Date(item.expires_at).toLocaleDateString() : 'No expiry'}
                      </Text>
                    </View>
                    <View style={lumoStyles.secretCodeActions}>
                      <Text style={[lumoStyles.secretStatus, active ? lumoStyles.secretStatusActive : lumoStyles.secretStatusInactive]}>
                        {active ? 'ACTIVE' : expired ? 'EXPIRED' : exhausted ? 'USED UP' : 'REVOKED'}
                      </Text>
                      {active ? (
                        <Pressable disabled={busyCodeId === item.id || deletingCodeId === item.id} onPress={() => void revokeSecretCode(item.id)} style={lumoStyles.revokeButton}>
                          {busyCodeId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <Text style={lumoStyles.revokeText}>Revoke</Text>}
                        </Pressable>
                      ) : null}
                      {deleteConfirmCodeId === item.id ? (
                        <View style={lumoStyles.deleteConfirm}>
                          <Text style={lumoStyles.deleteConfirmLabel}>Permanently delete?</Text>
                          <View style={lumoStyles.deleteConfirmActions}>
                            <Pressable disabled={deletingCodeId === item.id} onPress={() => setDeleteConfirmCodeId('')} style={lumoStyles.deleteCancelButton}>
                              <Text style={lumoStyles.deleteCancelText}>Cancel</Text>
                            </Pressable>
                            <Pressable disabled={deletingCodeId === item.id} onPress={() => void deleteSecretCode(item)} style={lumoStyles.deleteConfirmButton}>
                              {deletingCodeId === item.id ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={lumoStyles.deleteConfirmText}>Delete</Text>}
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <Pressable disabled={deletingCodeId === item.id || busyCodeId === item.id} onPress={() => setDeleteConfirmCodeId(item.id)} style={lumoStyles.deleteButton}>
                          {deletingCodeId === item.id ? <ActivityIndicator size="small" color={colors.danger} /> : <><Ionicons name="trash-outline" size={12} color={colors.danger} /><Text style={lumoStyles.deleteText}>Delete</Text></>}
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              }) : (
                <View style={lumoStyles.secretEmpty}>
                  <Ionicons name="ticket-outline" size={22} color={colors.dim} />
                  <Text style={lumoStyles.emptyTitle}>No Secret Codes yet</Text>
                  <Text style={lumoStyles.help}>Create a Coin, Gift or combo code above.</Text>
                </View>
              )}

              <View style={lumoStyles.secretAnalytics}>
                <View style={lumoStyles.secretListHeading}>
                  <Text style={lumoStyles.panelTitle}>Code analytics</Text>
                  <Text style={lumoStyles.listCount}>ALL-TIME</Text>
                </View>
                <View style={lumoStyles.secretStatsGrid}>
                  {[
                    { label: 'TOTAL CODES', value: secretCodeStats?.total_codes ?? 0 },
                    { label: 'ACTIVE CODES', value: secretCodeStats?.active_codes ?? 0 },
                    { label: 'REDEMPTIONS', value: secretCodeStats?.total_redemptions ?? 0 },
                    { label: 'COINS AWARDED', value: secretCodeStats?.total_coins_awarded ?? 0 },
                    { label: 'GIFTS AWARDED', value: secretCodeStats?.total_gifts_awarded ?? 0 },
                  ].map((stat) => (
                    <View key={stat.label} style={lumoStyles.secretStatCard}>
                      <Text style={lumoStyles.secretStatValue}>{Number(stat.value).toLocaleString('en-US')}</Text>
                      <Text style={lumoStyles.secretStatLabel}>{stat.label}</Text>
                    </View>
                  ))}
                </View>

                <View style={lumoStyles.secretListHeading}>
                  <Text style={lumoStyles.panelTitle}>Recent redemptions</Text>
                  <Text style={lumoStyles.listCount}>LATEST 50</Text>
                </View>
                {secretCodeRedemptions.length ? secretCodeRedemptions.map((item) => {
                  const giftName = gifts.find((gift) => gift.id === item.gift_id)?.title;
                  const reward = [
                    Number(item.coins_awarded) > 0 ? `${Number(item.coins_awarded).toLocaleString('en-US')} COINS` : '',
                    giftName ?? (item.gift_id ? 'GIFT' : ''),
                  ].filter(Boolean).join(' + ');
                  return (
                    <View key={item.id} style={lumoStyles.secretRedemptionRow}>
                      <View style={lumoStyles.secretCodeMain}>
                        <Text style={lumoStyles.secretCodeHint}>{item.code_hint}</Text>
                        <Text style={lumoStyles.secretRedemptionMember}>
                          {item.full_name || (item.username ? '@' + item.username : 'LUMO member')}
                        </Text>
                        <Text style={lumoStyles.secretCodeMeta}>{new Date(item.redeemed_at).toLocaleString()}</Text>
                      </View>
                      <Text style={lumoStyles.secretCodeReward}>{reward || 'REWARD'}</Text>
                    </View>
                  );
                }) : (
                  <View style={lumoStyles.secretEmpty}>
                    <Ionicons name="receipt-outline" size={20} color={colors.dim} />
                    <Text style={lumoStyles.emptyTitle}>No redemptions yet</Text>
                    <Text style={lumoStyles.help}>Members who redeem a code will appear here.</Text>
                  </View>
                )}
              </View>
            </View>
            ) : null}
          </>}
          <View style={lumoStyles.footer}><Ionicons name="shield-checkmark-outline" size={14} color={colors.dim} /><Text style={lumoStyles.footerText}>Only Owner, Developer and Admin can upload or manage gift assets. Public access is read-only.</Text></View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 18, paddingTop: 24, paddingBottom: 50 },
  container: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 5 },
  back: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1.5 },
  title: { color: colors.text, fontSize: 21, fontWeight: '900' },
  staff: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  staffText: { color: colors.success, fontSize: 7, fontWeight: '900', letterSpacing: 1 },
  panel: { padding: 16, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 9 },
  panelEyebrow: { color: colors.dim, fontSize: 7, fontWeight: '900', letterSpacing: 1.4 },
  panelTitle: { color: colors.text, fontSize: 17, fontWeight: '900', marginTop: 3 },
  help: { color: colors.muted, fontSize: 10, lineHeight: 15, marginBottom: 4 },
  fieldLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1, marginTop: 5 },
  input: { minHeight: 43, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: 11 },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  actionButton: { minHeight: 43, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.accentStrong, marginTop: 7 },
  actionButtonText: { color: colors.bg, fontSize: 10, fontWeight: '900' },
  disabled: { opacity: 0.55 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 9, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { color: colors.muted, fontSize: 7, fontWeight: '900' },
  chipTextActive: { color: colors.accentStrong },
  filePicker: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  fileCopy: { flex: 1, minWidth: 0, gap: 3 },
  fileTitle: { color: colors.text, fontSize: 10, fontWeight: '800' },
  fileMeta: { color: colors.dim, fontSize: 8 },
  previewThumb: { width: 39, height: 39, borderRadius: 8 },
  sectionNav: { flexDirection: 'row', gap: 7, padding: 5, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sectionTab: { flex: 1, minWidth: 0, minHeight: 66, justifyContent: 'space-between', paddingHorizontal: 9, paddingVertical: 9, borderRadius: 11, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: 'transparent' },
  sectionTabActive: { backgroundColor: colors.accentSoft, borderColor: colors.accentStrong },
  sectionTabTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTabCount: { color: colors.dim, fontSize: 9, fontWeight: '900' },
  sectionTabCountActive: { color: colors.accentStrong },
  sectionTabLabel: { color: colors.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.65 },
  sectionTabLabelActive: { color: colors.text },
  giftWorkflowHint: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11, paddingVertical: 10, borderRadius: 10, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  giftWorkflowHintText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  collectionList: { gap: 10, marginTop: 7 },
  collectionCard: { padding: 10, borderRadius: 14, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, gap: 0 },
  collectionCardActive: { borderColor: colors.accentStrong, backgroundColor: colors.surface },
  collectionCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  collectionSelect: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  partyIconBox: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  partyIconBoxActive: { backgroundColor: colors.accentSoft, borderColor: colors.accentStrong },
  partyGiftCount: { minWidth: 47, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, paddingVertical: 6, borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  partyGiftCountActive: { backgroundColor: colors.accentSoft, borderColor: colors.accentStrong },
  partyGiftCountValue: { color: colors.text, fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  partyGiftCountValueActive: { color: colors.accentStrong },
  partyGiftCountLabel: { color: colors.dim, fontSize: 6, fontWeight: '900', letterSpacing: 0.8 },
  partyGiftCountLabelActive: { color: colors.accentStrong },
  partyCardDetails: { marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 11 },
  partyCardDetailHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partyCardDetailTitle: { color: colors.text, fontSize: 13, fontWeight: '900' },
  partyCloseButton: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accentStrong },
  partyAvailableHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  partyGiftManager: { marginTop: 8, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.border, gap: 10 },
  partyGiftList: { gap: 7 },
  partyGiftRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 11, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  partyGiftThumb: { width: 48, height: 48, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.mediaBg },
  partyGiftCopy: { flex: 1, minWidth: 0, gap: 3 },
  partyAddButton: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 9, borderRadius: 8, backgroundColor: colors.accentStrong },
  partyAddText: { color: colors.bg, fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  partyRemoveButton: { minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.danger },
  partyRemoveText: { color: colors.danger, fontSize: 7, fontWeight: '900' },
  partyMoveHint: { color: colors.accentStrong, fontSize: 7, fontWeight: '800' },
  partyEmpty: { minHeight: 105, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 16, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  partyExpiredNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 10, borderRadius: 9, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  partyExpiredText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  partyGoGiftsButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.accentStrong },
  partyGoGiftsText: { color: colors.accentStrong, fontSize: 8, fontWeight: '900' },
  collectionRowWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  collectionDeleteButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surfaceRaised },
  collectionRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  collectionRowActive: { borderColor: colors.accentStrong, backgroundColor: colors.accentSoft },
  collectionRowCopy: { flex: 1, minWidth: 0, gap: 4 },
  collectionRowTitle: { color: colors.text, fontSize: 10, fontWeight: '900' },
  listHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 7 },
  listCount: { color: colors.dim, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  giftCard: { padding: 9, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 9 },
  giftRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  giftCardActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 7, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  giftEditButton: { minHeight: 31, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.accentStrong, backgroundColor: colors.accentSoft },
  giftEditButtonText: { color: colors.accentStrong, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  giftDeleteButton: { minHeight: 31, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surfaceRaised },
  giftDeleteButtonText: { color: colors.danger, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  giftDeleteConfirm: { padding: 11, borderRadius: 10, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.danger, gap: 9 },
  giftDeleteConfirmText: { color: colors.text, fontSize: 9, lineHeight: 14 },
  giftDeleteConfirmActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 7 },
  giftEditPanel: { padding: 12, borderRadius: 12, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.accentStrong, gap: 9 },
  giftEditHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 7, borderBottomWidth: 1, borderBottomColor: colors.border },
  giftEditTitle: { color: colors.text, fontSize: 13, fontWeight: '900', marginTop: 3 },
  giftEditClose: { width: 31, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  giftPreviewRemove: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 },
  giftPreviewRemoveText: { color: colors.danger, fontSize: 8, fontWeight: '800' },
  giftEditActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  giftEditCancel: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: colors.border },
  giftEditCancelText: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  modelThumb: { width: 68, height: 68, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.mediaBg },
  giftInfo: { flex: 1, minWidth: 0, gap: 4 },
  giftTitle: { color: colors.text, fontSize: 11, fontWeight: '900' },
  giftMeta: { color: colors.muted, fontSize: 8 },
  statusBlock: { alignItems: 'flex-end', gap: 7 },
  status: { color: colors.success, fontSize: 7, fontWeight: '900', letterSpacing: 1, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 7, backgroundColor: colors.successSoft },
  publishButton: { minWidth: 67, alignItems: 'center', paddingVertical: 5 },
  publishText: { color: colors.accentStrong, fontSize: 8, fontWeight: '900' },
  empty: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  emptyTitle: { color: colors.text, fontSize: 12, fontWeight: '800' },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 11, borderRadius: 10, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  error: { flex: 1, color: colors.danger, fontSize: 10, lineHeight: 15 },
  notice: { flex: 1, color: colors.success, fontSize: 10, lineHeight: 15 },
  loading: { minHeight: 200, alignItems: 'center', justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.border },
  footerText: { flex: 1, color: colors.dim, fontSize: 9, lineHeight: 14 },
  denied: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 12 },
  deniedTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  secretPanel: { padding: 16, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 10 },
  secretPanelHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  secretIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secretHeaderCopy: { flex: 1, minWidth: 0, gap: 2 },
  secretCount: { color: colors.dim, fontSize: 7, fontWeight: '900', letterSpacing: 0.8 },
  secretGiftChoices: { gap: 6 },
  secretGiftChoice: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 9, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secretGiftChoiceActive: { borderColor: colors.accentStrong, backgroundColor: colors.accentSoft },
  secretGiftName: { flex: 1, minWidth: 0, color: colors.muted, fontSize: 9, fontWeight: '800' },
  secretGiftNameActive: { color: colors.text },
  secretGiftPrice: { color: colors.dim, fontSize: 8, fontWeight: '900' },
  generatedCodeCard: { padding: 13, gap: 7, borderRadius: 12, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.accentStrong },
  generatedCodeLabel: { color: colors.accentStrong, fontSize: 7, fontWeight: '900', letterSpacing: 1.2 },
  generatedCodeValue: { color: colors.text, fontSize: 17, fontWeight: '900', letterSpacing: 0.8, lineHeight: 25 },
  secretListHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  secretCodeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 12, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secretCodeMain: { flex: 1, minWidth: 0, gap: 4 },
  secretCodeTitle: { color: colors.text, fontSize: 11, fontWeight: '900' },
  secretCodeHint: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  secretCodeFull: { color: colors.text, fontSize: 10, fontWeight: '900', letterSpacing: 0.45 },
  secretCodeReward: { color: colors.accentStrong, fontSize: 8, fontWeight: '900' },
  secretCodeMeta: { color: colors.dim, fontSize: 8, lineHeight: 12 },
  secretCodeActions: { alignItems: 'flex-end', gap: 7 },
  secretStatus: { fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  secretStatusActive: { color: colors.success },
  secretStatusInactive: { color: colors.dim },
  revokeButton: { minHeight: 26, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 7, borderWidth: 1, borderColor: colors.border },
  revokeText: { color: colors.danger, fontSize: 8, fontWeight: '900' },
  deleteButton: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 7, borderWidth: 1, borderColor: colors.danger },
  deleteText: { color: colors.danger, fontSize: 8, fontWeight: '900' },
  deleteConfirm: { alignItems: 'flex-end', gap: 5, padding: 6, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.danger },
  deleteConfirmLabel: { color: colors.text, fontSize: 7, fontWeight: '800' },
  deleteConfirmActions: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  deleteCancelButton: { minHeight: 24, justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6, borderWidth: 1, borderColor: colors.border },
  deleteCancelText: { color: colors.muted, fontSize: 7, fontWeight: '800' },
  deleteConfirmButton: { minHeight: 24, minWidth: 45, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, borderRadius: 6, backgroundColor: colors.danger },
  deleteConfirmText: { color: colors.bg, fontSize: 7, fontWeight: '900' },
  secretEmpty: { minHeight: 115, alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  secretAnalytics: { marginTop: 9, gap: 10 },
  secretStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  secretStatCard: { flexGrow: 1, flexBasis: '30%', minWidth: 92, padding: 11, gap: 5, borderRadius: 11, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secretStatValue: { color: colors.text, fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  secretStatLabel: { color: colors.dim, fontSize: 7, fontWeight: '900', letterSpacing: 0.6 },
  secretRedemptionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11, borderRadius: 11, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  secretRedemptionMember: { color: colors.text, fontSize: 9, fontWeight: '800' },
});
