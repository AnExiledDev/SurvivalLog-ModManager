using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using ModManager.Core;
using Mono.Cecil;

namespace ModManager.Adapters;

/// <summary>Reads a DLL's plugins and what it uses from outside itself, without loading it. Never throws.</summary>
internal static class DllScanner
{
    public static DllScan File(string path)
    {
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

            return Scan(stream);
        }
        catch (Exception ex)
        {
            return new DllScan.Unreadable(ex.Message);
        }
    }

    /// <param name="bytes">A DLL unpacked from an update's zip.</param>
    public static DllScan Bytes(byte[] bytes)
    {
        try
        {
            using var stream = new MemoryStream(bytes, false);

            return Scan(stream);
        }
        catch (Exception ex)
        {
            return new DllScan.Unreadable(ex.Message);
        }
    }

    /// <summary>The BepInEx plugins a DLL declares, or none when it can't be read.</summary>
    public static IReadOnlyList<PluginFile> Plugins(byte[] bytes)
    {
        try
        {
            using var stream = new MemoryStream(bytes, false);
            using var assembly = AssemblyDefinition.ReadAssembly(stream, new ReaderParameters { ReadingMode = ReadingMode.Deferred, InMemory = true });

            return PluginFileReader.Read(assembly);
        }
        catch (Exception)
        {
            return Array.Empty<PluginFile>();
        }
    }

    /// <summary>
    /// Deferred, because reading everything up front decodes every attribute, and a BepInDependency with flags needs
    /// BepInEx.Core found to decode, which fails on almost every mod's update.
    /// </summary>
    private static DllScan Scan(Stream stream)
    {
        using var assembly = AssemblyDefinition.ReadAssembly(stream, new ReaderParameters { ReadingMode = ReadingMode.Deferred, InMemory = true });
        var module = assembly.MainModule;
        var guids = PluginFileReader.Read(assembly).Select(plugin => plugin.Guid).ToList();
        var types = module.GetTypeReferences().Select(type => type.FullName).ToList();
        var members = module.GetMemberReferences().Where(member => member.DeclaringType != null).Select(member => member.DeclaringType.GetElementType().FullName + "::" + member.Name).ToList();
        var nativeImports = module.GetTypes().SelectMany(type => type.Methods).Where(method => method.IsPInvokeImpl).Select(method => method.PInvokeInfo?.EntryPoint ?? method.Name).ToList();
        var carriesProgram = module.Resources.OfType<EmbeddedResource>().Any(IsProgram);

        return new DllScan.Read(guids, new DllFacts(types, members, nativeImports, carriesProgram));
    }

    /// <summary>Every Windows program and DLL starts with "MZ"; a mod's pictures and pages never do.</summary>
    private static bool IsProgram(EmbeddedResource resource)
    {
        using var stream = resource.GetResourceStream();

        return stream.ReadByte() == 'M' && stream.ReadByte() == 'Z';
    }
}
